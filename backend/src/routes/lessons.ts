import type { FastifyInstance } from 'fastify';
import type { PoolClient } from 'pg';
import crypto from 'node:crypto';
import { z } from 'zod';
import { pool, withTransaction } from '../db.js';
import { redis, updateLeaderboardScore } from '../redis.js';
import { authenticateRequest } from '../middleware/authenticate.js';
import {
  assembleTemplate,
  validateCodeConstraintsServer,
} from '../services/codeValidator.js';
import {
  MAX_HEARTS,
  REPLAY_GEMS_REWARD,
  REPLAY_XP_REWARD,
  applyLessonCompletionStreak,
} from '../services/gamification.js';
import { formatDbDate, syncAndLoadUser, toProfileDto } from '../services/userMapper.js';
import type { ExecutionResult, LessonContent, LessonStep } from '../types/lesson.js';

interface LessonRow {
  id: string;
  language_id: string;
  module_index: number;
  module_title: string;
  lesson_index: number;
  title: string;
  xp_reward: number;
  gems_reward: number;
  estimated_minutes: number;
  content: LessonContent;
}

interface ProgressRow {
  lesson_id: string;
  status: 'unlocked' | 'completed';
  attempts: number;
  best_time_ms: number | null;
  completed_at: Date | null;
}

type ComputedStatus = 'locked' | 'unlocked' | 'completed';

const HEART_PENALTY_STATUSES = new Set([
  'QUIZ_WRONG',
  'TAP_WRONG',
  'SYNTAX_ERROR',
  'RUNTIME_ERROR',
  'WRONG_ANSWER',
  'TIME_LIMIT_EXCEEDED',
  'MEMORY_LIMIT_EXCEEDED',
]);

async function getOrderedLessonsWithStatus(
  client: PoolClient,
  userId: string,
  languageId: string,
) {
  const lessonsRes = await client.query<LessonRow>(
    `SELECT * FROM lessons
     WHERE language_id = $1
     ORDER BY module_index ASC, lesson_index ASC`,
    [languageId],
  );
  const progressRes = await client.query<ProgressRow>(
    `SELECT up.lesson_id, up.status, up.attempts, up.best_time_ms, up.completed_at
     FROM user_progress up
     JOIN lessons l ON l.id = up.lesson_id
     WHERE up.user_id = $1 AND l.language_id = $2`,
    [userId, languageId],
  );

  const progressMap = new Map(progressRes.rows.map((p) => [p.lesson_id, p]));
  const result: Array<{
    lesson: LessonRow;
    status: ComputedStatus;
    attempts: number;
    bestTimeMs: number | null;
    completedAt: string | null;
  }> = [];

  for (let i = 0; i < lessonsRes.rows.length; i++) {
    const lesson = lessonsRes.rows[i];
    const prog = progressMap.get(lesson.id);

    let status: ComputedStatus = 'locked';
    if (prog?.status === 'completed') {
      status = 'completed';
    } else if (i === 0) {
      status = 'unlocked';
    } else {
      const prevStatus = result[i - 1]?.status;
      if (prevStatus === 'completed' || prog?.status === 'unlocked') {
        status = 'unlocked';
      }
    }

    result.push({
      lesson,
      status,
      attempts: prog?.attempts ?? 0,
      bestTimeMs: prog?.best_time_ms ?? null,
      completedAt: prog?.completed_at ? new Date(prog.completed_at).toISOString() : null,
    });
  }

  return result;
}

function sanitizeStepsForClient(steps: LessonStep[], executionMode: string) {
  return steps.map((step) => {
    if (step.type === 'quiz') {
      const { correctOptionId: _hidden, ...rest } = step;
      return rest;
    }
    if (step.type === 'tap_to_fill') {
      const { solution: _hidden, ...rest } = step;
      return rest;
    }
    if (
      executionMode === 'server_sandbox' &&
      (step.type === 'bug_fix' || step.type === 'code_slot')
    ) {
      return {
        ...step,
        tests: step.tests
          .filter((t) => !t.isHidden)
          .map((t) => ({ ...t, harnessCode: '' })),
      };
    }
    return step;
  });
}

async function deductHeartInTx(
  client: PoolClient,
  userId: string,
  now: Date = new Date(),
): Promise<{ hearts: number; heartsChanged: boolean }> {
  const sync = await syncAndLoadUser(client, userId, now);
  if (!sync) throw new Error('USER_NOT_FOUND');

  if (sync.user.hearts <= 0) {
    return { hearts: 0, heartsChanged: false };
  }

  const nextHearts = sync.user.hearts - 1;
  const nextUpdatedAt =
    sync.user.hearts === MAX_HEARTS ? now : sync.user.hearts_updated_at;

  await client.query(
    `UPDATE users SET hearts = $2, hearts_updated_at = $3 WHERE id = $1`,
    [userId, nextHearts, nextUpdatedAt],
  );
  return { hearts: nextHearts, heartsChanged: true };
}

const checkStepSchema = z.object({
  sessionId: z.string().uuid(),
  stepId: z.string().min(1),
  selectedOptionId: z.string().optional(),
  slotValues: z.record(z.string()).optional(),
  clientResult: z
    .object({
      status: z.enum([
        'ACCEPTED',
        'SYNTAX_ERROR',
        'RUNTIME_ERROR',
        'WRONG_ANSWER',
        'TIME_LIMIT_EXCEEDED',
        'MEMORY_LIMIT_EXCEEDED',
        'CONSTRAINT_VIOLATION',
        'SANDBOX_ERROR',
      ]),
      message: z.string(),
      lineNumber: z.number().nullable().optional(),
      exceptionType: z.string().optional(),
      stdout: z.string().optional(),
      failedTest: z
        .object({
          input: z.string(),
          expected: z.string(),
          actual: z.string(),
        })
        .nullable()
        .optional(),
      durationMs: z.number().optional(),
    })
    .optional(),
});

const mistakeSchema = z.object({
  sessionId: z.string().uuid().optional(),
  stepIndex: z.number().int().min(0),
  stepId: z.string().min(1),
  errorStatus: z.string().default('WRONG_ANSWER'),
});

const completeLessonSchema = z.object({
  sessionId: z.string().uuid(),
  durationMs: z.number().int().min(0).max(3600000).optional(),
});

export async function lessonRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    '/api/v1/curriculum',
    { preHandler: authenticateRequest },
    async (request, reply) => {
      const query = request.query as { language_id?: string; languageId?: string };
      const client = await pool.connect();
      try {
        const userRes = await client.query<{ active_language_id: string }>(
          `SELECT active_language_id FROM users WHERE id = $1`,
          [request.authUserId],
        );
        const targetLang =
          query.language_id ||
          query.languageId ||
          userRes.rows[0]?.active_language_id ||
          'python';

        const langsRes = await client.query<{
          id: string;
          title: string;
          description: string;
          accent_color: string;
          execution_mode: string;
          sort_order: number;
        }>(
          `SELECT id, title, description, accent_color, execution_mode, sort_order
           FROM languages WHERE is_active = TRUE ORDER BY sort_order ASC`,
        );

        const lessonsWithStatus = await getOrderedLessonsWithStatus(
          client,
          request.authUserId,
          targetLang,
        );

        return reply.send({
          activeLanguageId: targetLang,
          languages: langsRes.rows.map((l) => ({
            id: l.id,
            title: l.title,
            description: l.description,
            accentColor: l.accent_color,
            executionMode: l.execution_mode,
            sortOrder: l.sort_order,
          })),
          lessons: lessonsWithStatus.map((item) => ({
            id: item.lesson.id,
            languageId: item.lesson.language_id,
            moduleIndex: item.lesson.module_index,
            moduleTitle: item.lesson.module_title,
            lessonIndex: item.lesson.lesson_index,
            title: item.lesson.title,
            xpReward: item.lesson.xp_reward,
            gemsReward: item.lesson.gems_reward,
            estimatedMinutes: item.lesson.estimated_minutes,
            status: item.status,
            attempts: item.attempts,
            bestTimeMs: item.bestTimeMs,
            completedAt: item.completedAt,
            summary: item.lesson.content.summary ?? '',
            stepsCount: item.lesson.content.steps.length,
          })),
        });
      } finally {
        client.release();
      }
    },
  );

  app.get(
    '/api/v1/lessons/:lessonId',
    { preHandler: authenticateRequest },
    async (request, reply) => {
      const { lessonId } = request.params as { lessonId: string };
      const client = await pool.connect();
      try {
        const lessonRes = await client.query<LessonRow & { execution_mode: string }>(
          `SELECT l.*, lang.execution_mode
           FROM lessons l
           JOIN languages lang ON lang.id = l.language_id
           WHERE l.id = $1`,
          [lessonId],
        );
        const lesson = lessonRes.rows[0];
        if (!lesson) {
          return reply.code(404).send({ error: 'LESSON_NOT_FOUND' });
        }

        const ordered = await getOrderedLessonsWithStatus(
          client,
          request.authUserId,
          lesson.language_id,
        );
        const current = ordered.find((x) => x.lesson.id === lesson.id);
        if (!current || current.status === 'locked') {
          return reply.code(403).send({
            error: 'LESSON_LOCKED',
            message: 'Сначала заверши предыдущий урок, чтобы открыть этот.',
          });
        }

        return reply.send({
          id: lesson.id,
          languageId: lesson.language_id,
          moduleIndex: lesson.module_index,
          moduleTitle: lesson.module_title,
          lessonIndex: lesson.lesson_index,
          title: lesson.title,
          xpReward: lesson.xp_reward,
          gemsReward: lesson.gems_reward,
          estimatedMinutes: lesson.estimated_minutes,
          status: current.status,
          attempts: current.attempts,
          bestTimeMs: current.bestTimeMs,
          completedAt: current.completedAt,
          content: {
            version: lesson.content.version,
            summary: lesson.content.summary,
            steps: sanitizeStepsForClient(lesson.content.steps, lesson.execution_mode),
          },
        });
      } finally {
        client.release();
      }
    },
  );

  app.post(
    '/api/v1/lessons/:lessonId/start',
    { preHandler: authenticateRequest },
    async (request, reply) => {
      const { lessonId } = request.params as { lessonId: string };
      const outcome = await withTransaction(async (client) => {
        const lessonRes = await client.query<LessonRow>(
          `SELECT * FROM lessons WHERE id = $1`,
          [lessonId],
        );
        const lesson = lessonRes.rows[0];
        if (!lesson) return { status: 404 as const };

        const ordered = await getOrderedLessonsWithStatus(
          client,
          request.authUserId,
          lesson.language_id,
        );
        const current = ordered.find((x) => x.lesson.id === lesson.id);
        if (!current || current.status === 'locked') {
          return {
            status: 403 as const,
            error: 'LESSON_LOCKED',
            message: 'Урок закрыт. Сначала заверши предыдущий урок.',
          };
        }

        const sync = await syncAndLoadUser(client, request.authUserId);
        if (!sync) return { status: 404 as const };

        const isReplay = current.status === 'completed';
        if (!isReplay && sync.user.hearts <= 0) {
          return {
            status: 403 as const,
            error: 'HEARTS_DEPLETED',
            message: 'Закончились жизни. Пройди работу над ошибками или восстанови жизни!',
            profile: toProfileDto(sync),
          };
        }

        await client.query(
          `INSERT INTO user_progress (user_id, lesson_id, status, attempts)
           VALUES ($1, $2, 'unlocked', 1)
           ON CONFLICT (user_id, lesson_id) DO UPDATE
             SET attempts = user_progress.attempts + 1`,
          [request.authUserId, lesson.id],
        );

        const sessionRes = await client.query<{ id: string }>(
          `INSERT INTO lesson_sessions (user_id, lesson_id, is_replay)
           VALUES ($1, $2, $3)
           RETURNING id`,
          [request.authUserId, lesson.id, isReplay],
        );

        return {
          status: 200 as const,
          sessionId: sessionRes.rows[0].id,
          isReplay,
          profile: toProfileDto(sync),
        };
      });

      if (outcome.status === 404) {
        return reply.code(404).send({ error: 'LESSON_NOT_FOUND' });
      }
      if (outcome.status === 403) {
        return reply.code(403).send({
          error: outcome.error,
          message: outcome.message,
          profile: 'profile' in outcome ? outcome.profile : undefined,
        });
      }

      return reply.send({
        sessionId: outcome.sessionId,
        isReplay: outcome.isReplay,
        profile: outcome.profile,
      });
    },
  );

  app.post(
    '/api/v1/lessons/:lessonId/check-step',
    { preHandler: authenticateRequest },
    async (request, reply) => {
      const { lessonId } = request.params as { lessonId: string };
      const parsed = checkStepSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'INVALID_PAYLOAD',
          message: 'Некорректные данные шага.',
        });
      }

      const { sessionId, stepId, selectedOptionId, slotValues, clientResult } = parsed.data;

      const outcome = await withTransaction(async (client) => {
        const lessonRes = await client.query<LessonRow>(
          `SELECT * FROM lessons WHERE id = $1`,
          [lessonId],
        );
        const lesson = lessonRes.rows[0];
        if (!lesson) return { code: 404 as const, body: { error: 'LESSON_NOT_FOUND' } };

        const ordered = await getOrderedLessonsWithStatus(
          client,
          request.authUserId,
          lesson.language_id,
        );
        const current = ordered.find((x) => x.lesson.id === lesson.id);
        if (!current || current.status === 'locked') {
          return {
            code: 403 as const,
            body: {
              error: 'LESSON_LOCKED',
              message: 'Попытка отправить решение заблокированного урока отклонена.',
            },
          };
        }

        const sessionRes = await client.query<{
          id: string;
          is_replay: boolean;
          passed_step_ids: string[];
          completed_at: Date | null;
        }>(
          `SELECT id, is_replay, passed_step_ids, completed_at
           FROM lesson_sessions
           WHERE id = $1 AND user_id = $2 AND lesson_id = $3
           FOR UPDATE`,
          [sessionId, request.authUserId, lesson.id],
        );
        const session = sessionRes.rows[0];
        if (!session || session.completed_at) {
          return {
            code: 400 as const,
            body: { error: 'INVALID_SESSION', message: 'Сессия урока не найдена или завершена.' },
          };
        }

        const stepIndex = lesson.content.steps.findIndex((s) => s.id === stepId);
        const step = lesson.content.steps[stepIndex];
        if (!step) {
          return { code: 404 as const, body: { error: 'STEP_NOT_FOUND' } };
        }

        let passed = false;
        let deductHeart = false;
        let executionResult: ExecutionResult | undefined;
        let feedbackMessage = '';
        let mistakeStatus = 'WRONG_ANSWER';

        if (step.type === 'theory') {
          passed = true;
          feedbackMessage = 'Материал изучен!';
        } else if (step.type === 'quiz') {
          if (!selectedOptionId) {
            return {
              code: 400 as const,
              body: { error: 'MISSING_OPTION', message: 'Выбери вариант ответа.' },
            };
          }
          passed = selectedOptionId === step.correctOptionId;
          feedbackMessage = passed
            ? step.explanation
            : `Неверно. ${step.explanation}`;
          if (!passed) {
            deductHeart = !session.is_replay;
            mistakeStatus = 'QUIZ_WRONG';
          }
        } else if (step.type === 'tap_to_fill') {
          const slots = step.slots ?? [];
          const sol = step.solution ?? {};
          const values = slotValues ?? {};
          const allFilled = slots.every((s) => Boolean(values[s.id]?.trim()));
          if (!allFilled) {
            return {
              code: 200 as const,
              body: {
                passed: false,
                heartsLost: 0,
                message: 'Заполни все пропуски плашками перед проверкой.',
                executionResult: {
                  status: 'CONSTRAINT_VIOLATION',
                  message: 'Заполни все пропуски плашками перед проверкой.',
                  durationMs: 0,
                } satisfies ExecutionResult,
                profile: toProfileDto((await syncAndLoadUser(client, request.authUserId))!),
              },
            };
          }

          passed = slots.every((s) => (values[s.id] ?? '').trim() === (sol[s.id] ?? '').trim());
          feedbackMessage = passed
            ? step.explanation
            : `Порядок или плашки неверны. ${step.explanation}`;
          if (!passed) {
            deductHeart = !session.is_replay;
            mistakeStatus = 'TAP_WRONG';
          }
        } else if (step.type === 'bug_fix' || step.type === 'code_slot') {
          const assembled = assembleTemplate(step.template, slotValues ?? {});
          if (!assembled.ok) {
            executionResult = {
              status: 'CONSTRAINT_VIOLATION',
              message: assembled.message,
              durationMs: 0,
            };
            passed = false;
            deductHeart = false;
          } else {
            const constraintCheck = validateCodeConstraintsServer(
              assembled.code,
              lesson.language_id,
              step.constraints,
              slotValues,
            );
            if (!constraintCheck.ok) {
              executionResult = constraintCheck.result;
              passed = false;
              deductHeart = false;
            } else {
              executionResult = clientResult
                ? { ...clientResult, durationMs: clientResult.durationMs ?? 0 }
                : {
                    status: 'WRONG_ANSWER',
                    message: 'Не получен результат проверки.',
                    durationMs: 0,
                  };
              passed = executionResult.status === 'ACCEPTED';
              deductHeart =
                !passed &&
                !session.is_replay &&
                HEART_PENALTY_STATUSES.has(executionResult.status);
              mistakeStatus = executionResult.status;
            }
          }
          feedbackMessage = executionResult.message;
        }

        let heartsLost = 0;
        if (passed) {
          const passedIds = Array.isArray(session.passed_step_ids)
            ? [...session.passed_step_ids]
            : [];
          if (!passedIds.includes(step.id)) {
            passedIds.push(step.id);
            await client.query(
              `UPDATE lesson_sessions SET passed_step_ids = $2::jsonb WHERE id = $1`,
              [session.id, JSON.stringify(passedIds)],
            );
          }
          await client.query(
            `UPDATE user_mistakes SET is_resolved = TRUE, updated_at = NOW()
             WHERE user_id = $1 AND lesson_id = $2 AND step_id = $3`,
            [request.authUserId, lesson.id, step.id],
          );
        } else {
          if (deductHeart) {
            const res = await deductHeartInTx(client, request.authUserId);
            if (res.heartsChanged) heartsLost = 1;
          }
          if (
            mistakeStatus !== 'SANDBOX_ERROR' &&
            mistakeStatus !== 'CONSTRAINT_VIOLATION'
          ) {
            await client.query(
              `INSERT INTO user_mistakes (user_id, lesson_id, step_index, step_id, error_status, is_resolved)
               VALUES ($1, $2, $3, $4, $5, FALSE)
               ON CONFLICT (user_id, lesson_id, step_id) DO UPDATE
                 SET error_status = EXCLUDED.error_status,
                     is_resolved = FALSE,
                     updated_at = NOW()`,
              [request.authUserId, lesson.id, stepIndex, step.id, mistakeStatus],
            );
          }
        }

        const updatedSync = await syncAndLoadUser(client, request.authUserId);
        return {
          code: 200 as const,
          body: {
            passed,
            heartsLost,
            message: feedbackMessage,
            explanation: 'explanation' in step ? step.explanation : undefined,
            executionResult,
            profile: toProfileDto(updatedSync!),
          },
        };
      });

      return reply.code(outcome.code).send(outcome.body);
    },
  );

  app.post(
    '/api/v1/lessons/:lessonId/mistake',
    { preHandler: authenticateRequest },
    async (request, reply) => {
      const { lessonId } = request.params as { lessonId: string };
      const parsed = mistakeSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'INVALID_PAYLOAD' });
      }

      const sync = await withTransaction(async (client) => {
        let isReplay = false;
        if (parsed.data.sessionId) {
          const sess = await client.query<{ is_replay: boolean }>(
            `SELECT is_replay FROM lesson_sessions WHERE id = $1 AND user_id = $2`,
            [parsed.data.sessionId, request.authUserId],
          );
          isReplay = Boolean(sess.rows[0]?.is_replay);
        }

        await client.query(
          `INSERT INTO user_mistakes (user_id, lesson_id, step_index, step_id, error_status, is_resolved)
           VALUES ($1, $2, $3, $4, $5, FALSE)
           ON CONFLICT (user_id, lesson_id, step_id) DO UPDATE
             SET error_status = EXCLUDED.error_status,
                 is_resolved = FALSE,
                 updated_at = NOW()`,
          [
            request.authUserId,
            lessonId,
            parsed.data.stepIndex,
            parsed.data.stepId,
            parsed.data.errorStatus,
          ],
        );

        if (!isReplay && HEART_PENALTY_STATUSES.has(parsed.data.errorStatus)) {
          await deductHeartInTx(client, request.authUserId);
        }

        return syncAndLoadUser(client, request.authUserId);
      });

      if (!sync) return reply.code(404).send({ error: 'USER_NOT_FOUND' });
      return reply.send({ profile: toProfileDto(sync) });
    },
  );

  app.post(
    '/api/v1/lessons/:lessonId/complete',
    { preHandler: authenticateRequest },
    async (request, reply) => {
      const { lessonId } = request.params as { lessonId: string };
      const parsed = completeLessonSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'INVALID_PAYLOAD' });
      }

      const outcome = await withTransaction(async (client) => {
        const lessonRes = await client.query<LessonRow>(
          `SELECT * FROM lessons WHERE id = $1`,
          [lessonId],
        );
        const lesson = lessonRes.rows[0];
        if (!lesson) return { code: 404 as const, body: { error: 'LESSON_NOT_FOUND' } };

        const ordered = await getOrderedLessonsWithStatus(
          client,
          request.authUserId,
          lesson.language_id,
        );
        const currentIdx = ordered.findIndex((x) => x.lesson.id === lesson.id);
        const current = ordered[currentIdx];
        if (!current || current.status === 'locked') {
          return {
            code: 403 as const,
            body: { error: 'LESSON_LOCKED', message: 'Урок заблокирован.' },
          };
        }

        const sessionRes = await client.query<{
          id: string;
          is_replay: boolean;
          passed_step_ids: string[];
          completed_at: Date | null;
        }>(
          `SELECT id, is_replay, passed_step_ids, completed_at
           FROM lesson_sessions
           WHERE id = $1 AND user_id = $2 AND lesson_id = $3
           FOR UPDATE`,
          [parsed.data.sessionId, request.authUserId, lesson.id],
        );
        const session = sessionRes.rows[0];
        if (!session || session.completed_at) {
          return {
            code: 400 as const,
            body: { error: 'INVALID_SESSION', message: 'Сессия урока не найдена или завершена.' },
          };
        }

        const passedSet = new Set(session.passed_step_ids ?? []);
        const missingSteps = lesson.content.steps.filter((s) => !passedSet.has(s.id));
        if (missingSteps.length > 0) {
          return {
            code: 400 as const,
            body: {
              error: 'INCOMPLETE_STEPS',
              message: 'Необходимо пройти все шаги урока перед завершением.',
              missingStepIds: missingSteps.map((s) => s.id),
            },
          };
        }

        await client.query(
          `UPDATE lesson_sessions SET completed_at = NOW() WHERE id = $1`,
          [session.id],
        );

        const existingProgRes = await client.query<ProgressRow>(
          `SELECT * FROM user_progress WHERE user_id = $1 AND lesson_id = $2 FOR UPDATE`,
          [request.authUserId, lesson.id],
        );
        const alreadyCompleted = existingProgRes.rows[0]?.status === 'completed';
        const xpEarned = alreadyCompleted ? REPLAY_XP_REWARD : lesson.xp_reward;
        const gemsEarned = alreadyCompleted ? REPLAY_GEMS_REWARD : lesson.gems_reward;

        await client.query(
          `INSERT INTO user_progress (user_id, lesson_id, status, attempts, best_time_ms, completed_at)
           VALUES ($1, $2, 'completed', 1, $3, NOW())
           ON CONFLICT (user_id, lesson_id) DO UPDATE
             SET status = 'completed',
                 best_time_ms = CASE
                   WHEN user_progress.best_time_ms IS NULL THEN EXCLUDED.best_time_ms
                   WHEN EXCLUDED.best_time_ms IS NULL THEN user_progress.best_time_ms
                   ELSE LEAST(user_progress.best_time_ms, EXCLUDED.best_time_ms)
                 END,
                 completed_at = COALESCE(user_progress.completed_at, NOW())`,
          [request.authUserId, lesson.id, parsed.data.durationMs ?? null],
        );

        const nextLesson = ordered[currentIdx + 1]?.lesson;
        if (nextLesson) {
          await client.query(
            `INSERT INTO user_progress (user_id, lesson_id, status, attempts)
             VALUES ($1, $2, 'unlocked', 0)
             ON CONFLICT (user_id, lesson_id) DO NOTHING`,
            [request.authUserId, nextLesson.id],
          );
        }

        const sync = await syncAndLoadUser(client, request.authUserId);
        if (!sync) return { code: 404 as const, body: { error: 'USER_NOT_FOUND' } };

        const streakResult = applyLessonCompletionStreak({
          currentStreak: sync.user.current_streak,
          maxStreak: sync.user.max_streak,
          streakFreezes: sync.user.streak_freezes,
          lastStreakDate: formatDbDate(sync.user.last_streak_date),
          timezone: sync.user.timezone,
        });

        await client.query(
          `UPDATE users
           SET xp = xp + $2,
               gems = gems + $3,
               current_streak = $4,
               max_streak = $5,
               streak_freezes = $6,
               last_streak_date = $7::date
           WHERE id = $1`,
          [
            request.authUserId,
            xpEarned,
            gemsEarned,
            streakResult.currentStreak,
            streakResult.maxStreak,
            streakResult.streakFreezes,
            streakResult.lastStreakDate,
          ],
        );

        const refreshed = await syncAndLoadUser(client, request.authUserId);
        return {
          code: 200 as const,
          userId: request.authUserId,
          newXp: refreshed!.user.xp,
          body: {
            xpEarned,
            gemsEarned,
            isReplay: alreadyCompleted,
            streakIncremented: streakResult.streakIncremented,
            freezeConsumed: streakResult.freezeConsumed,
            streakBroken: streakResult.streakBroken,
            unlockedNextLessonId: nextLesson?.id ?? null,
            profile: toProfileDto(refreshed!),
          },
        };
      });

      if (outcome.code === 200 && 'newXp' in outcome) {
        await updateLeaderboardScore(outcome.userId, outcome.newXp);
      }

      return reply.code(outcome.code).send(outcome.body);
    },
  );

  // Mistake Practice ("Работа над ошибками")
  app.get(
    '/api/v1/practice/mistakes',
    { preHandler: authenticateRequest },
    async (request, reply) => {
      const mistakesRes = await pool.query<{
        lesson_id: string;
        step_id: string;
        language_id: string;
        execution_mode: string;
        lesson_title: string;
        steps: LessonStep[];
      }>(
        `SELECT um.lesson_id, um.step_id, l.language_id, lang.execution_mode, l.title AS lesson_title, l.content->'steps' AS steps
         FROM user_mistakes um
         JOIN lessons l ON l.id = um.lesson_id
         JOIN languages lang ON lang.id = l.language_id
         WHERE um.user_id = $1 AND um.is_resolved = FALSE
         ORDER BY um.updated_at DESC
         LIMIT 3`,
        [request.authUserId],
      );

      const tasks: Array<{
        lessonId: string;
        languageId: string;
        lessonTitle: string;
        step: ReturnType<typeof sanitizeStepsForClient>[number];
      }> = [];

      for (const row of mistakesRes.rows) {
        const step = row.steps.find((s) => s.id === row.step_id);
        if (step) {
          tasks.push({
            lessonId: row.lesson_id,
            languageId: row.language_id,
            lessonTitle: row.lesson_title,
            step: sanitizeStepsForClient([step], row.execution_mode)[0],
          });
        }
      }

      if (tasks.length === 0) {
        const fallbackRes = await pool.query<LessonRow & { execution_mode: string }>(
          `SELECT l.*, lang.execution_mode
           FROM lessons l
           JOIN languages lang ON lang.id = l.language_id
           WHERE l.language_id IN ('python', 'javascript')
           ORDER BY l.module_index ASC, l.lesson_index ASC
           LIMIT 3`,
        );
        for (const lesson of fallbackRes.rows) {
          const practical = lesson.content.steps.find(
            (s) => s.type === 'quiz' || s.type === 'tap_to_fill',
          );
          if (practical) {
            tasks.push({
              lessonId: lesson.id,
              languageId: lesson.language_id,
              lessonTitle: lesson.title,
              step: sanitizeStepsForClient([practical], lesson.execution_mode)[0],
            });
          }
        }
      }

      const practiceToken = crypto.randomUUID();
      try {
        await redis.set(
          `codepulse:practice:${practiceToken}`,
          JSON.stringify({ userId: request.authUserId }),
          'EX',
          1800,
        );
      } catch {
        // Ignore Redis error
      }

      return reply.send({ practiceToken, tasks });
    },
  );

  app.post(
    '/api/v1/practice/check-item',
    { preHandler: authenticateRequest },
    async (request, reply) => {
      const bodySchema = z.object({
        lessonId: z.string().uuid(),
        stepId: z.string().min(1),
        selectedOptionId: z.string().optional(),
        slotValues: z.record(z.string()).optional(),
        clientResult: z.object({ status: z.string(), message: z.string() }).optional(),
      });
      const parsed = bodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'INVALID_PAYLOAD' });
      }

      const lessonRes = await pool.query<LessonRow>(`SELECT * FROM lessons WHERE id = $1`, [
        parsed.data.lessonId,
      ]);
      const lesson = lessonRes.rows[0];
      const step = lesson?.content.steps.find((s) => s.id === parsed.data.stepId);
      if (!lesson || !step) return reply.code(404).send({ error: 'STEP_NOT_FOUND' });

      let passed = false;
      let message = 'Попробуй ещё раз!';
      if (step.type === 'quiz') {
        passed = parsed.data.selectedOptionId === step.correctOptionId;
        message = passed ? step.explanation : `Неверно. ${step.explanation}`;
      } else if (step.type === 'tap_to_fill') {
        const slots = step.slots ?? [];
        const sol = step.solution ?? {};
        const vals = parsed.data.slotValues ?? {};
        passed = slots.every((s) => (vals[s.id] ?? '').trim() === (sol[s.id] ?? '').trim());
        message = passed ? step.explanation : `Проверь плашки. ${step.explanation}`;
      } else if (step.type === 'bug_fix' || step.type === 'code_slot') {
        const assembled = assembleTemplate(step.template, parsed.data.slotValues ?? {});
        if (assembled.ok) {
          const check = validateCodeConstraintsServer(
            assembled.code,
            lesson.language_id,
            step.constraints,
            parsed.data.slotValues,
          );
          passed = check.ok && parsed.data.clientResult?.status === 'ACCEPTED';
          message = check.ok
            ? parsed.data.clientResult?.message || 'Код верный!'
            : check.result.message;
        }
      }

      return reply.send({ passed, message });
    },
  );

  app.post(
    '/api/v1/practice/complete',
    { preHandler: authenticateRequest },
    async (request, reply) => {
      const schema = z.object({
        practiceToken: z.string().uuid(),
        resolvedItems: z.array(
          z.object({
            lessonId: z.string().uuid(),
            stepId: z.string().min(1),
          }),
        ),
      });
      const parsed = schema.safeParse(request.body);
      if (!parsed.success || parsed.data.resolvedItems.length === 0) {
        return reply.code(400).send({ error: 'INVALID_PRACTICE' });
      }

      try {
        const stored = await redis.get(`codepulse:practice:${parsed.data.practiceToken}`);
        if (stored) {
          const data = JSON.parse(stored) as { userId: string };
          if (data.userId !== request.authUserId) {
            return reply.code(403).send({ error: 'FORBIDDEN' });
          }
          await redis.del(`codepulse:practice:${parsed.data.practiceToken}`);
        }
      } catch {
        // Ignore Redis error
      }

      const result = await withTransaction(async (client) => {
        const sync = await syncAndLoadUser(client, request.authUserId);
        if (!sync) return null;

        for (const item of parsed.data.resolvedItems) {
          await client.query(
            `UPDATE user_mistakes
             SET is_resolved = TRUE, updated_at = NOW()
             WHERE user_id = $1 AND lesson_id = $2 AND step_id = $3`,
            [request.authUserId, item.lessonId, item.stepId],
          );
        }

        const nextHearts = Math.min(MAX_HEARTS, sync.user.hearts + 1);
        await client.query(
          `UPDATE users
           SET hearts = $2,
               hearts_updated_at = NOW(),
               xp = xp + 5
           WHERE id = $1`,
          [request.authUserId, nextHearts],
        );

        const refreshed = await syncAndLoadUser(client, request.authUserId);
        return refreshed!;
      });

      if (!result) return reply.code(404).send({ error: 'USER_NOT_FOUND' });
      await updateLeaderboardScore(result.user.id, result.user.xp);

      return reply.send({
        heartsRestored: 1,
        xpEarned: 5,
        profile: toProfileDto(result),
      });
    },
  );
}
