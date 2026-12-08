export const MAX_HEARTS = 5;
export const HEART_REGEN_SECONDS = 4 * 3600; // 14,400 seconds = 4 hours
export const MAX_STREAK_FREEZES = 2;
export const REPLAY_XP_REWARD = 5;
export const REPLAY_GEMS_REWARD = 2;
export const HEART_REFILL_GEMS_COST = 100;
export const STREAK_FREEZE_GEMS_COST = 50;
export const TIMEZONE_CHANGE_COOLDOWN_MS = 24 * 3600 * 1000;

export interface HeartRegenState {
  hearts: number;
  heartsUpdatedAt: Date;
  nextHeartInSeconds: number | null;
  changed: boolean;
}

export function calculateLazyHearts(
  hearts: number,
  heartsUpdatedAt: Date,
  now: Date = new Date(),
): HeartRegenState {
  if (hearts >= MAX_HEARTS) {
    return {
      hearts: MAX_HEARTS,
      heartsUpdatedAt,
      nextHeartInSeconds: null,
      changed: false,
    };
  }

  const elapsedSec = Math.max(
    0,
    Math.floor((now.getTime() - heartsUpdatedAt.getTime()) / 1000),
  );
  const recovered = Math.floor(elapsedSec / HEART_REGEN_SECONDS);

  if (recovered <= 0) {
    return {
      hearts,
      heartsUpdatedAt,
      nextHeartInSeconds: HEART_REGEN_SECONDS - elapsedSec,
      changed: false,
    };
  }

  const newHearts = Math.min(MAX_HEARTS, hearts + recovered);
  if (newHearts >= MAX_HEARTS) {
    return {
      hearts: MAX_HEARTS,
      heartsUpdatedAt: now,
      nextHeartInSeconds: null,
      changed: true,
    };
  }

  const newUpdatedAt = new Date(
    heartsUpdatedAt.getTime() + recovered * HEART_REGEN_SECONDS * 1000,
  );
  const remainderSec = elapsedSec % HEART_REGEN_SECONDS;

  return {
    hearts: newHearts,
    heartsUpdatedAt: newUpdatedAt,
    nextHeartInSeconds: HEART_REGEN_SECONDS - remainderSec,
    changed: true,
  };
}

export function isValidIanaTimezone(tz: string): boolean {
  if (!tz || typeof tz !== 'string') return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

export function normalizeTimezone(tz?: string | null): string {
  if (tz && isValidIanaTimezone(tz)) return tz;
  return 'UTC';
}

export function getLocalDateString(date: Date, timeZone: string): string {
  const safeTz = normalizeTimezone(timeZone);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

export function diffCalendarDays(dateA: string, dateB: string): number {
  const [yA, mA, dA] = dateA.split('-').map(Number);
  const [yB, mB, dB] = dateB.split('-').map(Number);
  const utcA = Date.UTC(yA, mA - 1, dA);
  const utcB = Date.UTC(yB, mB - 1, dB);
  return Math.round((utcB - utcA) / (24 * 3600 * 1000));
}

export function addCalendarDays(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return dt.toISOString().slice(0, 10);
}

export interface StreakEvaluationInput {
  currentStreak: number;
  maxStreak: number;
  streakFreezes: number;
  lastStreakDate: string | null;
  timezone: string;
}

export interface StreakEvaluationResult extends StreakEvaluationInput {
  changed: boolean;
  freezeConsumed: number;
  streakBroken: boolean;
}

/**
 * Evaluates missed calendar days upon profile load or auth using user's IANA timezone.
 */
export function evaluateStreakDecay(
  state: StreakEvaluationInput,
  now: Date = new Date(),
): StreakEvaluationResult {
  if (!state.lastStreakDate || state.currentStreak <= 0) {
    return {
      ...state,
      changed: false,
      freezeConsumed: 0,
      streakBroken: false,
    };
  }

  const todayLocal = getLocalDateString(now, state.timezone);
  const diffDays = diffCalendarDays(state.lastStreakDate, todayLocal);

  if (diffDays <= 1) {
    return {
      ...state,
      changed: false,
      freezeConsumed: 0,
      streakBroken: false,
    };
  }

  const missedDays = diffDays - 1;
  if (state.streakFreezes >= missedDays) {
    const yesterdayLocal = addCalendarDays(todayLocal, -1);
    return {
      ...state,
      streakFreezes: state.streakFreezes - missedDays,
      lastStreakDate: yesterdayLocal,
      changed: true,
      freezeConsumed: missedDays,
      streakBroken: false,
    };
  }

  return {
    ...state,
    currentStreak: 0,
    streakFreezes: 0,
    changed: true,
    freezeConsumed: 0,
    streakBroken: true,
  };
}

export interface StreakCompletionResult extends StreakEvaluationResult {
  streakIncremented: boolean;
}

/**
 * Updates daily streak upon completing a full lesson in the user's local calendar day.
 */
export function applyLessonCompletionStreak(
  state: StreakEvaluationInput,
  now: Date = new Date(),
): StreakCompletionResult {
  const decayed = evaluateStreakDecay(state, now);
  const todayLocal = getLocalDateString(now, state.timezone);

  if (decayed.lastStreakDate === todayLocal && decayed.currentStreak > 0) {
    return {
      ...decayed,
      streakIncremented: false,
    };
  }

  const nextStreak = decayed.currentStreak + 1;
  const nextMax = Math.max(decayed.maxStreak, nextStreak);

  return {
    ...decayed,
    currentStreak: nextStreak,
    maxStreak: nextMax,
    lastStreakDate: todayLocal,
    changed: true,
    streakIncremented: true,
  };
}

export function canChangeTimezone(
  timezoneUpdatedAt: Date | null,
  now: Date = new Date(),
): { allowed: boolean; nextAllowedAt: Date | null } {
  if (!timezoneUpdatedAt) {
    return { allowed: true, nextAllowedAt: null };
  }
  const nextAllowedMs = timezoneUpdatedAt.getTime() + TIMEZONE_CHANGE_COOLDOWN_MS;
  if (now.getTime() >= nextAllowedMs) {
    return { allowed: true, nextAllowedAt: null };
  }
  return { allowed: false, nextAllowedAt: new Date(nextAllowedMs) };
}
