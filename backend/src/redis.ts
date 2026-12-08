import { Redis } from 'ioredis';
import { config } from './config.js';
import { pool } from './db.js';

export const redis = new Redis(config.redisUrl, {
  maxRetriesPerRequest: 2,
  lazyConnect: true,
});

redis.on('error', (err: Error) => {
  console.warn('[redis] connection warning:', err.message);
});

const LEADERBOARD_KEY = 'codepulse:leaderboard:xp';

export async function updateLeaderboardScore(userId: string, xp: number): Promise<void> {
  try {
    await redis.zadd(LEADERBOARD_KEY, xp, userId);
  } catch {
    // Fallback handled by Postgres queries
  }
}

export interface LeaderboardRow {
  userId: string;
  displayName: string;
  username: string | null;
  xp: number;
  currentStreak: number;
  rank: number;
}

export async function fetchLeaderboard(limit = 20): Promise<LeaderboardRow[]> {
  try {
    const raw = await redis.zrevrange(LEADERBOARD_KEY, 0, limit - 1, 'WITHSCORES');
    if (raw.length >= 2) {
      const ids: string[] = [];
      for (let i = 0; i < raw.length; i += 2) {
        ids.push(raw[i]);
      }
      const { rows } = await pool.query<{
        id: string;
        first_name: string | null;
        username: string | null;
        xp: number;
        current_streak: number;
      }>(
        `SELECT id, first_name, username, xp, current_streak
         FROM users
         WHERE id = ANY($1::uuid[])`,
        [ids],
      );
      const map = new Map(rows.map((r) => [r.id, r]));
      const result: LeaderboardRow[] = [];
      for (let idx = 0; idx < ids.length; idx++) {
        const u = map.get(ids[idx]);
        if (!u) continue;
        result.push({
          userId: u.id,
          displayName: u.first_name || u.username || 'Участник',
          username: u.username,
          xp: u.xp,
          currentStreak: u.current_streak,
          rank: result.length + 1,
        });
      }
      if (result.length > 0) return result;
    }
  } catch {
    // Fall back to Postgres
  }

  const { rows } = await pool.query<{
    id: string;
    first_name: string | null;
    username: string | null;
    xp: number;
    current_streak: number;
  }>(
    `SELECT id, first_name, username, xp, current_streak
     FROM users
     ORDER BY xp DESC, current_streak DESC, created_at ASC
     LIMIT $1`,
    [limit],
  );

  return rows.map((u, idx) => ({
    userId: u.id,
    displayName: u.first_name || u.username || 'Участник',
    username: u.username,
    xp: u.xp,
    currentStreak: u.current_streak,
    rank: idx + 1,
  }));
}
