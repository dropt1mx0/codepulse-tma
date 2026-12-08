import type { PoolClient } from 'pg';
import {
  MAX_HEARTS,
  MAX_STREAK_FREEZES,
  calculateLazyHearts,
  canChangeTimezone,
  evaluateStreakDecay,
} from './gamification.js';

export interface DbUserRow {
  id: string;
  telegram_id: string | number | null;
  email: string | null;
  username: string | null;
  first_name: string | null;
  xp: number;
  gems: number;
  hearts: number;
  hearts_updated_at: Date;
  current_streak: number;
  max_streak: number;
  streak_freezes: number;
  last_streak_date: Date | string | null;
  timezone: string;
  timezone_updated_at: Date | null;
  active_language_id: string;
  created_at: Date;
}

export function formatDbDate(val: Date | string | null): string | null {
  if (!val) return null;
  if (typeof val === 'string') return val.slice(0, 10);
  const y = val.getFullYear();
  const m = String(val.getMonth() + 1).padStart(2, '0');
  const d = String(val.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export interface ProfileSyncResult {
  user: DbUserRow;
  nextHeartInSeconds: number | null;
  freezeConsumed: number;
  streakBroken: boolean;
  unresolvedMistakesCount: number;
}

export async function syncAndLoadUser(
  client: PoolClient,
  userId: string,
  now: Date = new Date(),
): Promise<ProfileSyncResult | null> {
  const { rows } = await client.query<DbUserRow>(
    `SELECT * FROM users WHERE id = $1 FOR UPDATE`,
    [userId],
  );
  const row = rows[0];
  if (!row) return null;

  const heartState = calculateLazyHearts(
    row.hearts,
    new Date(row.hearts_updated_at),
    now,
  );
  const streakState = evaluateStreakDecay(
    {
      currentStreak: row.current_streak,
      maxStreak: row.max_streak,
      streakFreezes: row.streak_freezes,
      lastStreakDate: formatDbDate(row.last_streak_date),
      timezone: row.timezone,
    },
    now,
  );

  if (heartState.changed || streakState.changed) {
    const updated = await client.query<DbUserRow>(
      `UPDATE users
       SET hearts = $2,
           hearts_updated_at = $3,
           current_streak = $4,
           max_streak = $5,
           streak_freezes = $6,
           last_streak_date = $7::date
       WHERE id = $1
       RETURNING *`,
      [
        userId,
        heartState.hearts,
        heartState.heartsUpdatedAt,
        streakState.currentStreak,
        streakState.maxStreak,
        streakState.streakFreezes,
        streakState.lastStreakDate,
      ],
    );
    Object.assign(row, updated.rows[0]);
  }

  const mistakesRes = await client.query<{ cnt: string }>(
    `SELECT COUNT(*)::text AS cnt FROM user_mistakes WHERE user_id = $1 AND is_resolved = FALSE`,
    [userId],
  );

  return {
    user: row,
    nextHeartInSeconds: heartState.nextHeartInSeconds,
    freezeConsumed: streakState.freezeConsumed,
    streakBroken: streakState.streakBroken,
    unresolvedMistakesCount: Number(mistakesRes.rows[0]?.cnt ?? 0),
  };
}

export function toProfileDto(sync: ProfileSyncResult, now: Date = new Date()) {
  const u = sync.user;
  const tzCheck = canChangeTimezone(
    u.timezone_updated_at ? new Date(u.timezone_updated_at) : null,
    now,
  );
  return {
    id: u.id,
    telegramId: u.telegram_id !== null ? Number(u.telegram_id) : null,
    email: u.email,
    username: u.username,
    firstName: u.first_name,
    displayName: u.first_name || u.username || 'Разработчик',
    xp: u.xp,
    gems: u.gems,
    hearts: u.hearts,
    maxHearts: MAX_HEARTS,
    nextHeartInSeconds: sync.nextHeartInSeconds,
    currentStreak: u.current_streak,
    maxStreak: u.max_streak,
    streakFreezes: u.streak_freezes,
    maxStreakFreezes: MAX_STREAK_FREEZES,
    lastStreakDate: formatDbDate(u.last_streak_date),
    timezone: u.timezone,
    timezoneCanChange: tzCheck.allowed,
    nextTimezoneChangeAt: tzCheck.nextAllowedAt?.toISOString() ?? null,
    activeLanguageId: u.active_language_id,
    unresolvedMistakesCount: sync.unresolvedMistakesCount,
  };
}
