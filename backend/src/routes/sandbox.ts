import type { FastifyInstance } from 'fastify';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import { withTransaction } from '../db.js';
import { authenticateRequest } from '../middleware/authenticate.js';
import {
  assembleTemplate,
  executeViaPiston,
  validateCodeConstraintsServer,
} from '../services/codeValidator.js';
import { MAX_HEARTS } from '../services/gamification.js';
import { syncAndLoadUser, toProfileDto } from '../services/userMapper.js';
import type {
  BugFixStep,
  CodeSlotStep,
  ExecutionResult,
  LessonContent,
} from '../types/lesson.js';

const HEART_PENALTY_STATUSES = new Set([
  'SYNTAX_ERROR',
  'RUNTIME_ERROR',
  'WRONG_ANSWER',
  'TIME_LIMIT_EXCEEDED',
  'MEMORY_LIMIT_EXCEEDED',
]);

const executeCodeSchema = z.object({
  lessonId: z.string().uuid(),
  stepIndex: z.number().int().min(0),
  sessionId: z.string().uuid().optional(),
  languageId: z.enum(['cpp', 'rust', 'python', 'javascript']),
  slots: z.record(z.string()),
});

async function deductHeartAndRecordMistake(
  client: PoolClient,
  userId: string,
  lessonId: string,
  stepIndex: number,
  stepId: string,
  errorStatus: string,
  isReplay: boolean,
): Promise<number> {
  if (errorStatus !== 'SANDBOX_ERROR' && errorStatus !== 'CONSTRAINT_VIOLATION') {
    await client.query(
      `INSERT INTO user_mistakes (user_id, lesson_id, step_index, step_id, error_status, is_resolved)
       VALUES ($1, $2, $3, $4, $5, FALSE)
       ON CONFLICT (user_id, lesson_id, step_id) DO UPDATE
         SET error_status = EXCLUDED.error_status,
             is_resolved = FALSE,
             updated_at = NOW()`,
      [userId, lessonId, stepIndex, stepId, errorStatus],
    );
  }

  if (isReplay || !HEART_PENALTY_STATUSES.has(errorStatus)) {
    return 0;
  }

  const sync = await syncAndLoadUser(client, userId);
  if (!sync || sync.user.hearts <= 0) return 0;

  const nextHearts = sync.user.hearts - 1;
  const nextUpdatedAt =
    sync.user.hearts === MAX_HEARTS ? new Date() : sync.user.hearts_updated_at;
  await client.query(
    `UPDATE users SET hearts = $2, hearts_updated_at = $3 WHERE id = $1`,
    [userId, nextHearts, nextUpdatedAt],
  );
  return 1;
}

export async function sandboxRoutes(app: FastifyInstance): Promise<void> {
  app.post(
    '/api/v1/code/execute',
    { preHandler: authenticateRequest },
    async (request, reply) => {
      const parsed = executeCodeSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'INVALID_PAYLOAD',
          message: 'Некорректные данные для выполнения кода.',
        });
      }

      const { lessonId, stepIndex, sessionId, languageId, slots } = parsed.data;

      const outcome = await withTransaction(async (client) => {
        const lessonRes = await client.query<{
          id: string;
          language_id: string;
          content: LessonContent;
        }>(`SELECT id, language_id, content FROM lessons WHERE id = $1`, [lessonId]);
        const lesson = lessonRes.rows[0];
        if (!lesson || lesson.language_id !== languageId) {
          return {
            code: 404 as const,
            body: {
              status: 'SANDBOX_ERROR',
              message: 'Урок или шаг не найден.',
              durationMs: 0,
            },
          };
        }

        const step = lesson.content.steps[stepIndex];
        if (!step || (step.type !== 'code_slot' && step.type !== 'bug_fix')) {
          return {
            code: 400 as const,
            body: {
              status: 'CONSTRAINT_VIOLATION',
              message: 'Выбранный шаг не поддерживает выполнение кода.',
              durationMs: 0,
            },
          };
        }

        const codeStep = step as BugFixStep | CodeSlotStep;
        let isReplay = false;
        let sessionPassedIds: string[] = [];

        if (sessionId) {
          const sessRes = await client.query<{
            is_replay: boolean;
            passed_step_ids: string[];
            completed_at: Date | null;
          }>(
            `SELECT is_replay, passed_step_ids, completed_at
             FROM lesson_sessions
             WHERE id = $1 AND user_id = $2 AND lesson_id = $3
             FOR UPDATE`,
            [sessionId, request.authUserId, lesson.id],
          );
          if (sessRes.rows[0] && !sessRes.rows[0].completed_at) {
            isReplay = sessRes.rows[0].is_replay;
            sessionPassedIds = Array.isArray(sessRes.rows[0].passed_step_ids)
              ? [...sessRes.rows[0].passed_step_ids]
              : [];
          }
        }

        const assembled = assembleTemplate(codeStep.template, slots);
        let result: ExecutionResult;
        if (!assembled.ok) {
          result = {
            status: 'CONSTRAINT_VIOLATION',
            message: assembled.message,
            durationMs: 0,
          };
        } else {
          const constraintCheck = validateCodeConstraintsServer(
            assembled.code,
            languageId,
            codeStep.constraints,
            slots,
          );
          if (!constraintCheck.ok) {
            result = constraintCheck.result;
          } else if (languageId === 'cpp' || languageId === 'rust') {
            result = await executeViaPiston(languageId, assembled.code, codeStep.tests);
          } else {
            result = {
              status: 'SANDBOX_ERROR',
              message: 'Клиентские языки (Python/JS) должны проверяться в Web Worker.',
              durationMs: 0,
            };
          }
        }

        let heartsLost = 0;
        if (result.status === 'ACCEPTED') {
          if (sessionId && !sessionPassedIds.includes(codeStep.id)) {
            sessionPassedIds.push(codeStep.id);
            await client.query(
              `UPDATE lesson_sessions SET passed_step_ids = $2::jsonb WHERE id = $1`,
              [sessionId, JSON.stringify(sessionPassedIds)],
            );
          }
          await client.query(
            `UPDATE user_mistakes SET is_resolved = TRUE, updated_at = NOW()
             WHERE user_id = $1 AND lesson_id = $2 AND step_id = $3`,
            [request.authUserId, lesson.id, codeStep.id],
          );
        } else {
          heartsLost = await deductHeartAndRecordMistake(
            client,
            request.authUserId,
            lesson.id,
            stepIndex,
            codeStep.id,
            result.status,
            isReplay,
          );
        }

        const sync = await syncAndLoadUser(client, request.authUserId);
        return {
          code: 200 as const,
          body: {
            ...result,
            passed: result.status === 'ACCEPTED',
            heartsLost,
            executionResult: result,
            profile: toProfileDto(sync!),
          },
        };
      });

      return reply.code(outcome.code).send(outcome.body);
    },
  );
}
