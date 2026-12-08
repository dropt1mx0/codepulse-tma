import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool, withTransaction } from '../db.js';
import { config } from '../config.js';
import { updateLeaderboardScore } from '../redis.js';
import { normalizeTimezone } from '../services/gamification.js';
import { signSessionToken, validateTelegramInitData } from '../services/telegramAuth.js';
import { syncAndLoadUser, toProfileDto, type DbUserRow } from '../services/userMapper.js';

const telegramAuthSchema = z.object({
  initData: z.string().min(1),
  timezone: z.string().optional(),
});

const devAuthSchema = z.object({
  username: z.string().min(2).max(40).optional(),
  firstName: z.string().min(1).max(64).optional(),
  timezone: z.string().optional(),
});

const pwaAuthSchema = z.object({
  email: z.string().email().max(255),
  firstName: z.string().min(1).max(64).optional(),
  timezone: z.string().optional(),
});

export async function authRoutes(app: FastifyInstance): Promise<void> {
  app.post('/api/v1/auth/telegram', async (request, reply) => {
    const parsed = telegramAuthSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(401).send({
        error: 'INVALID_INIT_DATA',
        message: 'Отсутствуют данные Telegram initData.',
      });
    }

    let validated;
    try {
      validated = validateTelegramInitData(parsed.data.initData);
    } catch (err) {
      const code = err instanceof Error ? err.message : 'INVALID_INIT_DATA';
      return reply.code(401).send({
        error: code,
        message: 'Невалидная или устаревшая подпись Telegram Mini App.',
      });
    }

    const tz = normalizeTimezone(parsed.data.timezone);
    const tgUser = validated.user;
    const firstName =
      [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ') ||
      tgUser.username ||
      `User ${tgUser.id}`;

    const result = await withTransaction(async (client) => {
      const upsert = await client.query<DbUserRow>(
        `INSERT INTO users (telegram_id, username, first_name, timezone)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (telegram_id) DO UPDATE
           SET username = COALESCE(EXCLUDED.username, users.username),
               first_name = COALESCE(EXCLUDED.first_name, users.first_name)
         RETURNING *`,
        [tgUser.id, tgUser.username ?? null, firstName.slice(0, 64), tz],
      );
      const sync = await syncAndLoadUser(client, upsert.rows[0].id);
      if (!sync) throw new Error('USER_LOAD_FAILED');
      return sync;
    });

    await updateLeaderboardScore(result.user.id, result.user.xp);
    const token = signSessionToken(result.user.id);

    return reply.send({
      token,
      profile: toProfileDto(result),
      notifications: {
        freezeConsumed: result.freezeConsumed,
        streakBroken: result.streakBroken,
      },
    });
  });

  app.post('/api/v1/auth/dev', async (request, reply) => {
    if (!config.enableDevAuth) {
      return reply.code(403).send({
        error: 'DEV_AUTH_DISABLED',
        message: 'Dev-авторизация отключена в production.',
      });
    }

    const parsed = devAuthSchema.safeParse(request.body ?? {});
    const username = parsed.success && parsed.data.username ? parsed.data.username : 'dev_learner';
    const firstName =
      parsed.success && parsed.data.firstName ? parsed.data.firstName : 'Демо Ученик';
    const tz = normalizeTimezone(parsed.success ? parsed.data.timezone : undefined);

    let hashVal = 900000000;
    for (let i = 0; i < username.length; i++) {
      hashVal = (hashVal * 31 + username.charCodeAt(i)) % 999999999;
    }
    const devTgId = 900000000 + Math.abs(hashVal);

    const result = await withTransaction(async (client) => {
      const upsert = await client.query<DbUserRow>(
        `INSERT INTO users (telegram_id, username, first_name, timezone)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (telegram_id) DO UPDATE
           SET username = EXCLUDED.username,
               first_name = EXCLUDED.first_name
         RETURNING *`,
        [devTgId, username, firstName.slice(0, 64), tz],
      );
      const sync = await syncAndLoadUser(client, upsert.rows[0].id);
      if (!sync) throw new Error('USER_LOAD_FAILED');
      return sync;
    });

    await updateLeaderboardScore(result.user.id, result.user.xp);
    const token = signSessionToken(result.user.id);

    return reply.send({
      token,
      profile: toProfileDto(result),
      notifications: {
        freezeConsumed: result.freezeConsumed,
        streakBroken: result.streakBroken,
      },
    });
  });

  app.post('/api/v1/auth/pwa', async (request, reply) => {
    const parsed = pwaAuthSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'INVALID_EMAIL',
        message: 'Укажите корректный email для входа в PWA-режиме.',
      });
    }

    const email = parsed.data.email.trim().toLowerCase();
    const firstName = (parsed.data.firstName || email.split('@')[0]).slice(0, 64);
    const tz = normalizeTimezone(parsed.data.timezone);

    const result = await withTransaction(async (client) => {
      const existing = await client.query<DbUserRow>(
        `SELECT * FROM users WHERE email = $1`,
        [email],
      );
      let userId: string;
      if (existing.rows[0]) {
        userId = existing.rows[0].id;
      } else {
        const created = await client.query<DbUserRow>(
          `INSERT INTO users (email, username, first_name, timezone)
           VALUES ($1, $2, $3, $4)
           RETURNING *`,
          [email, email.split('@')[0].slice(0, 32), firstName, tz],
        );
        userId = created.rows[0].id;
      }
      const sync = await syncAndLoadUser(client, userId);
      if (!sync) throw new Error('USER_LOAD_FAILED');
      return sync;
    });

    await updateLeaderboardScore(result.user.id, result.user.xp);
    const token = signSessionToken(result.user.id);

    return reply.send({
      token,
      profile: toProfileDto(result),
      notifications: {
        freezeConsumed: result.freezeConsumed,
        streakBroken: result.streakBroken,
      },
    });
  });

  app.get('/api/v1/health', async (_request, reply) => {
    try {
      await pool.query('SELECT 1');
      return reply.send({ ok: true, db: 'up' });
    } catch {
      return reply.code(503).send({ ok: false, db: 'down' });
    }
  });
}
