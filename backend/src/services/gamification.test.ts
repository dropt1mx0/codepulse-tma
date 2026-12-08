import { describe, expect, it } from 'vitest';
import {
  HEART_REGEN_SECONDS,
  applyLessonCompletionStreak,
  calculateLazyHearts,
  canChangeTimezone,
  evaluateStreakDecay,
  getLocalDateString,
} from './gamification.js';

describe('gamification domain rules', () => {
  it('regenerates 1 heart per 4h lazily while preserving remainder time', () => {
    const start = new Date('2026-12-01T00:00:00Z');
    const nineHoursLater = new Date(start.getTime() + 9 * 3600 * 1000);
    const res = calculateLazyHearts(1, start, nineHoursLater);
    expect(res.hearts).toBe(3);
    expect(res.changed).toBe(true);
    expect(res.nextHeartInSeconds).toBe(3 * 3600);
    expect(res.heartsUpdatedAt.toISOString()).toBe('2026-12-01T08:00:00.000Z');

    const fullLater = new Date(start.getTime() + 25 * 3600 * 1000);
    const full = calculateLazyHearts(1, start, fullLater);
    expect(full.hearts).toBe(5);
    expect(full.nextHeartInSeconds).toBeNull();
  });

  it('keeps timer countdown accurate when < 4h elapsed', () => {
    const start = new Date('2026-12-01T10:00:00Z');
    const oneHourLater = new Date(start.getTime() + 3600 * 1000);
    const res = calculateLazyHearts(4, start, oneHourLater);
    expect(res.hearts).toBe(4);
    expect(res.changed).toBe(false);
    expect(res.nextHeartInSeconds).toBe(HEART_REGEN_SECONDS - 3600);
  });

  it('computes streak in user IANA timezone rather than server UTC', () => {
    const utcMoment = new Date('2026-12-06T22:30:00Z');
    expect(getLocalDateString(utcMoment, 'UTC')).toBe('2026-12-06');
    expect(getLocalDateString(utcMoment, 'Asia/Tokyo')).toBe('2026-12-07');

    const res = applyLessonCompletionStreak(
      {
        currentStreak: 4,
        maxStreak: 4,
        streakFreezes: 0,
        lastStreakDate: '2026-12-06',
        timezone: 'Asia/Tokyo',
      },
      utcMoment,
    );
    expect(res.streakIncremented).toBe(true);
    expect(res.currentStreak).toBe(5);
    expect(res.lastStreakDate).toBe('2026-12-07');
  });

  it('does not double increment streak on same local day', () => {
    const now = new Date('2026-12-06T15:00:00Z');
    const res = applyLessonCompletionStreak(
      {
        currentStreak: 3,
        maxStreak: 5,
        streakFreezes: 1,
        lastStreakDate: '2026-12-06',
        timezone: 'UTC',
      },
      now,
    );
    expect(res.streakIncremented).toBe(false);
    expect(res.currentStreak).toBe(3);
  });

  it('consumes 1 streak freeze when 1 calendar day missed and adds +1 on lesson completion', () => {
    const now = new Date('2026-12-06T12:00:00Z');
    const res = applyLessonCompletionStreak(
      {
        currentStreak: 7,
        maxStreak: 10,
        streakFreezes: 2,
        lastStreakDate: '2026-12-04',
        timezone: 'UTC',
      },
      now,
    );
    expect(res.freezeConsumed).toBe(1);
    expect(res.streakFreezes).toBe(1);
    expect(res.currentStreak).toBe(8);
    expect(res.streakBroken).toBe(false);
  });

  it('resets current_streak and streak_freezes when missed days exceed freezes, preserving max_streak', () => {
    const now = new Date('2026-12-06T12:00:00Z');
    const decay = evaluateStreakDecay(
      {
        currentStreak: 9,
        maxStreak: 12,
        streakFreezes: 1,
        lastStreakDate: '2026-12-02', // 3 missed days > 1 freeze
        timezone: 'UTC',
      },
      now,
    );
    expect(decay.currentStreak).toBe(0);
    expect(decay.streakFreezes).toBe(0);
    expect(decay.maxStreak).toBe(12);
    expect(decay.streakBroken).toBe(true);
  });

  it('enforces 24h cooldown on timezone changes', () => {
    const now = new Date('2026-12-06T12:00:00Z');
    const tenHoursAgo = new Date(now.getTime() - 10 * 3600 * 1000);
    expect(canChangeTimezone(tenHoursAgo, now).allowed).toBe(false);

    const twentyFiveHoursAgo = new Date(now.getTime() - 25 * 3600 * 1000);
    expect(canChangeTimezone(twentyFiveHoursAgo, now).allowed).toBe(true);
  });
});
