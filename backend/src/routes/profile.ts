import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool, withTransaction } from '../db.js';
import { fetchLeaderboard } from '../redis.js';
import { authenticateRequest } from '../middleware/authenticate.js';
import {
  HEART_REFILL_GEMS_COST,
  MAX_HEARTS,
  MAX_STREAK_FREEZES,
  STREAK_FREEZE_GEMS_COST,
  canChangeTimezone,
  isValidIanaTimezone,
} from '../services/gamification.js';
import { syncAndLoadUser, toProfileDto } from '../services/userMapper.js';

const timezoneBodySchema = z.object({
  timezone: z.string().min(1).max(64),
});

const languageBodySchema = z.object({
  languageId: z.string().min(1).max(32),
});

const shopBuySchema = z.object({
  item: z.enum(['streak_freeze', 'refill_hearts']),
});

async function queryLanguageProgress(userId: string) {
  const res = await pool.query<{
    language_id: string;
    title: string;
    description: string;
    accent_color: string;
    execution_mode: string;
    sort_order: number;
    total_lessons: string;
    completed_lessons: string;
  }>(
    `SELECT
       lang.id AS language_id,
       lang.title,
       lang.description,
       lang.accent_color,
       lang.execution_mode,
       lang.sort_order,
       COUNT(l.id)::text AS total_lessons,
       COUNT(up.lesson_id) FILTER (WHERE up.status = 'completed')::text AS completed_lessons
     FROM languages lang
     LEFT JOIN lessons l ON l.language_id = lang.id
     LEFT JOIN user_progress up ON up.lesson_id = l.id AND up.user_id = $1
     WHERE lang.is_active = TRUE
     GROUP BY lang.id, lang.title, lang.description, lang.accent_color, lang.execution_mode, lang.sort_order
     ORDER BY lang.sort_order ASC`,
    [userId],
  );

  return res.rows.map((r) => ({
    languageId: r.language_id,
    title: r.title,
    description: r.description,
    accentColor: r.accent_color,
    executionMode: r.execution_mode,
    sortOrder: r.sort_order,
    totalLessons: Number(r.total_lessons),
    completedLessons: Number(r.completed_lessons),
  }));
}

export async function profileRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    '/api/v1/languages',
    { preHandler: authenticateRequest },
    async (request, reply) => {
      const languages = await queryLanguageProgress(request.authUserId);
      return reply.send({ languages });
    },
  );

  app.get(
    '/api/v1/profile',
    { preHandler: authenticateRequest },
    async (request, reply) => {
      const userId = request.authUserId;
      const sync = await withTransaction(async (client) => {
        return syncAndLoadUser(client, userId);
      });

      if (!sync) {
        return reply.code(404).send({ error: 'USER_NOT_FOUND' });
      }

      const languageProgress = await queryLanguageProgress(userId);
      return reply.send({
        profile: toProfileDto(sync),
        languageProgress,
        notifications: {
          freezeConsumed: sync.freezeConsumed,
          streakBroken: sync.streakBroken,
        },
      });
    },
  );

  app.patch(
    '/api/v1/profile/timezone',
    { preHandler: authenticateRequest },
    async (request, reply) => {
      const parsed = timezoneBodySchema.safeParse(request.body);
      if (!parsed.success || !isValidIanaTimezone(parsed.data.timezone)) {
        return reply.code(400).send({
          error: 'INVALID_TIMEZONE',
          message: 'Укажите корректный часовой пояс формата IANA (например, Europe/Kyiv).',
        });
      }

      const userId = request.authUserId;
      const outcome = await withTransaction(async (client) => {
        const sync = await syncAndLoadUser(client, userId);
        if (!sync) return { status: 404 as const };

        if (sync.user.timezone === parsed.data.timezone) {
          return { status: 200 as const, sync };
        }

        const cooldown = canChangeTimezone(
          sync.user.timezone_updated_at ? new Date(sync.user.timezone_updated_at) : null,
        );
        if (!cooldown.allowed) {
          return {
            status: 429 as const,
            nextAllowedAt: cooldown.nextAllowedAt?.toISOString() ?? null,
          };
        }

        await client.query(
          `UPDATE users SET timezone = $2, timezone_updated_at = NOW() WHERE id = $1`,
          [userId, parsed.data.timezone],
        );
        const reloaded = await syncAndLoadUser(client, userId);
        return { status: 200 as const, sync: reloaded! };
      });

      if (outcome.status === 404) {
        return reply.code(404).send({ error: 'USER_NOT_FOUND' });
      }
      if (outcome.status === 429) {
        return reply.code(429).send({
          error: 'TIMEZONE_COOLDOWN',
          message: 'Часовой пояс можно менять не чаще 1 раза в 24 часа.',
          nextTimezoneChangeAt: outcome.nextAllowedAt,
        });
      }

      return reply.send({ profile: toProfileDto(outcome.sync) });
    },
  );

  app.patch(
    '/api/v1/profile/language',
    { preHandler: authenticateRequest },
    async (request, reply) => {
      const parsed = languageBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'INVALID_LANGUAGE' });
      }

      const langCheck = await pool.query(
        `SELECT id FROM languages WHERE id = $1 AND is_active = TRUE`,
        [parsed.data.languageId],
      );
      if (langCheck.rowCount === 0) {
        return reply.code(404).send({ error: 'LANGUAGE_NOT_FOUND' });
      }

      const sync = await withTransaction(async (client) => {
        await client.query(
          `UPDATE users SET active_language_id = $2 WHERE id = $1`,
          [request.authUserId, parsed.data.languageId],
        );
        return syncAndLoadUser(client, request.authUserId);
      });

      if (!sync) return reply.code(404).send({ error: 'USER_NOT_FOUND' });
      return reply.send({ profile: toProfileDto(sync) });
    },
  );

  app.post(
    '/api/v1/shop/buy',
    { preHandler: authenticateRequest },
    async (request, reply) => {
      const parsed = shopBuySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'INVALID_ITEM',
          message: 'Неизвестный товар магазина.',
        });
      }

      const { item } = parsed.data;
      const outcome = await withTransaction(async (client) => {
        const sync = await syncAndLoadUser(client, request.authUserId);
        if (!sync) return { status: 404 as const };

        if (item === 'refill_hearts') {
          if (sync.user.hearts >= MAX_HEARTS) {
            return {
              status: 400 as const,
              error: 'HEARTS_ALREADY_FULL',
              message: 'У тебя уже полный запас жизней (5/5).',
            };
          }
          if (sync.user.gems < HEART_REFILL_GEMS_COST) {
            return {
              status: 400 as const,
              error: 'INSUFFICIENT_GEMS',
              message: `Недостаточно кристаллов (нужно ${HEART_REFILL_GEMS_COST}).`,
            };
          }
          await client.query(
            `UPDATE users
             SET hearts = $2,
                 hearts_updated_at = NOW(),
                 gems = gems - $3
             WHERE id = $1`,
            [request.authUserId, MAX_HEARTS, HEART_REFILL_GEMS_COST],
          );
        } else {
          if (sync.user.streak_freezes >= MAX_STREAK_FREEZES) {
            return {
              status: 400 as const,
              error: 'MAX_FREEZES_REACHED',
              message: 'Достигнут максимум заморозок стрика (2 шт.).',
            };
          }
          if (sync.user.gems < STREAK_FREEZE_GEMS_COST) {
            return {
              status: 400 as const,
              error: 'INSUFFICIENT_GEMS',
              message: `Недостаточно кристаллов (нужно ${STREAK_FREEZE_GEMS_COST}).`,
            };
          }
          await client.query(
            `UPDATE users
             SET streak_freezes = streak_freezes + 1,
                 gems = gems - $2
             WHERE id = $1`,
            [request.authUserId, STREAK_FREEZE_GEMS_COST],
          );
        }

        const updated = await syncAndLoadUser(client, request.authUserId);
        return { status: 200 as const, sync: updated! };
      });

      if (outcome.status === 404) {
        return reply.code(404).send({ error: 'USER_NOT_FOUND' });
      }
      if (outcome.status === 400) {
        return reply.code(400).send({ error: outcome.error, message: outcome.message });
      }
      return reply.send({ profile: toProfileDto(outcome.sync) });
    },
  );

  app.get('/api/v1/leaderboard', async (_request, reply) => {
    const entries = await fetchLeaderboard(20);
    return reply.send({ entries });
  });
}
