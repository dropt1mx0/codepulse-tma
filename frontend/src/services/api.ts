import type {
  ExecutionResult,
  LanguageId,
  LanguageInfo,
  LanguageProgressStats,
  LeaderboardEntry,
  LessonDetail,
  LessonStep,
  LessonSummary,
  UserProfile,
} from '../types/lesson';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public extra?: Record<string, unknown>,
  ) {
    super(message);
  }
}

async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
  } = {},
): Promise<T> {
  const { method = 'GET', token, body } = options;
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Потеряно соединение с сервером. Проверь интернет и попробуй снова.',
    );
  }

  let data: Record<string, unknown> = {};
  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    // Empty body
  }

  if (!response.ok) {
    throw new ApiError(
      response.status,
      String(data.error ?? 'API_ERROR'),
      String(data.message ?? `Ошибка сервера (${response.status})`),
      data,
    );
  }

  return data as T;
}

export interface AuthResponse {
  token: string;
  profile: UserProfile;
  notifications: {
    freezeConsumed: number;
    streakBroken: boolean;
  };
}

export function authTelegram(initData: string, timezone: string): Promise<AuthResponse> {
  return apiRequest('/api/v1/auth/telegram', {
    method: 'POST',
    body: { initData, timezone },
  });
}

export function authDev(
  timezone: string,
  username = 'demo_coder',
  firstName = 'Демо Разработчик',
): Promise<AuthResponse> {
  return apiRequest('/api/v1/auth/dev', {
    method: 'POST',
    body: { timezone, username, firstName },
  });
}

export function authPwa(email: string, timezone: string): Promise<AuthResponse> {
  return apiRequest('/api/v1/auth/pwa', {
    method: 'POST',
    body: { email, timezone },
  });
}

export interface ProfileResponse {
  profile: UserProfile;
  languageProgress: LanguageProgressStats[];
  notifications: {
    freezeConsumed: number;
    streakBroken: boolean;
  };
}

export function fetchProfile(token: string): Promise<ProfileResponse> {
  return apiRequest('/api/v1/profile', { token });
}

export function fetchLanguages(
  token: string,
): Promise<{ languages: LanguageProgressStats[] }> {
  return apiRequest('/api/v1/languages', { token });
}

export function updateTimezone(
  token: string,
  timezone: string,
): Promise<{ profile: UserProfile }> {
  return apiRequest('/api/v1/profile/timezone', {
    method: 'PATCH',
    token,
    body: { timezone },
  });
}

export function switchLanguage(
  token: string,
  languageId: LanguageId,
): Promise<{ profile: UserProfile }> {
  return apiRequest('/api/v1/profile/language', {
    method: 'PATCH',
    token,
    body: { languageId },
  });
}

export function buyShopItem(
  token: string,
  item: 'streak_freeze' | 'refill_hearts',
): Promise<{ profile: UserProfile }> {
  return apiRequest('/api/v1/shop/buy', {
    method: 'POST',
    token,
    body: { item },
  });
}

export function fetchLeaderboard(): Promise<{ entries: LeaderboardEntry[] }> {
  return apiRequest('/api/v1/leaderboard');
}

export interface CurriculumResponse {
  activeLanguageId: LanguageId;
  languages: LanguageInfo[];
  lessons: LessonSummary[];
}

export function fetchCurriculum(
  token: string,
  languageId?: LanguageId,
): Promise<CurriculumResponse> {
  const qs = languageId ? `?language_id=${encodeURIComponent(languageId)}` : '';
  return apiRequest(`/api/v1/curriculum${qs}`, { token });
}

export function fetchLessonDetail(token: string, lessonId: string): Promise<LessonDetail> {
  return apiRequest(`/api/v1/lessons/${lessonId}`, { token });
}

export function startLessonSession(
  token: string,
  lessonId: string,
): Promise<{ sessionId: string; isReplay: boolean; profile: UserProfile }> {
  return apiRequest(`/api/v1/lessons/${lessonId}/start`, {
    method: 'POST',
    token,
  });
}

export interface CheckStepResponse {
  passed: boolean;
  heartsLost: number;
  message: string;
  explanation?: string;
  executionResult?: ExecutionResult;
  profile: UserProfile;
}

export function checkLessonStep(
  token: string,
  lessonId: string,
  payload: {
    sessionId: string;
    stepId: string;
    selectedOptionId?: string;
    slotValues?: Record<string, string>;
    clientResult?: ExecutionResult;
  },
): Promise<CheckStepResponse> {
  return apiRequest(`/api/v1/lessons/${lessonId}/check-step`, {
    method: 'POST',
    token,
    body: payload,
  });
}

export interface CompleteLessonResponse {
  xpEarned: number;
  gemsEarned: number;
  isReplay: boolean;
  streakIncremented: boolean;
  freezeConsumed: number;
  streakBroken: boolean;
  unlockedNextLessonId: string | null;
  profile: UserProfile;
}

export function completeLessonSession(
  token: string,
  lessonId: string,
  sessionId: string,
  durationMs: number,
): Promise<CompleteLessonResponse> {
  return apiRequest(`/api/v1/lessons/${lessonId}/complete`, {
    method: 'POST',
    token,
    body: { sessionId, durationMs },
  });
}

export interface PracticeTask {
  lessonId: string;
  languageId: LanguageId;
  lessonTitle: string;
  step: LessonStep;
}

export function fetchMistakePractice(
  token: string,
): Promise<{ practiceToken: string; tasks: PracticeTask[] }> {
  return apiRequest('/api/v1/practice/mistakes', { token });
}

export function checkPracticeItem(
  token: string,
  payload: {
    lessonId: string;
    stepId: string;
    selectedOptionId?: string;
    slotValues?: Record<string, string>;
    clientResult?: ExecutionResult;
  },
): Promise<{ passed: boolean; message: string }> {
  return apiRequest('/api/v1/practice/check-item', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function completeMistakePractice(
  token: string,
  practiceToken: string,
  resolvedItems: Array<{ lessonId: string; stepId: string }>,
): Promise<{ heartsRestored: number; xpEarned: number; profile: UserProfile }> {
  return apiRequest('/api/v1/practice/complete', {
    method: 'POST',
    token,
    body: { practiceToken, resolvedItems },
  });
}
