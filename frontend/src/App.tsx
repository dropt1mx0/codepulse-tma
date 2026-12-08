import { useCallback, useEffect, useState } from 'react';
import { BookOpen, Loader2, Trophy, User } from 'lucide-react';
import type {
  LanguageId,
  LanguageInfo,
  LanguageProgressStats,
  LeaderboardEntry,
  LessonDetail,
  LessonSummary,
  UserProfile,
} from './types/lesson';
import {
  ApiError,
  authDev,
  authPwa,
  authTelegram,
  buyShopItem,
  fetchCurriculum,
  fetchLeaderboard,
  fetchLessonDetail,
  fetchProfile,
  startLessonSession,
  switchLanguage,
  updateTimezone,
} from './services/api';
import { detectClientTimezone, initTelegramWebApp } from './services/telegram';
import { ErrorBoundary, NetworkRetryScreen } from './components/common/ErrorBoundary';
import { AuthScreen } from './components/common/AuthScreen';
import { OutOfHeartsModal } from './components/modals/OutOfHeartsModal';
import { CurriculumMapScreen } from './screens/CurriculumMapScreen';
import { LessonRunnerScreen } from './screens/LessonRunnerScreen';
import { MistakePracticeScreen } from './screens/MistakePracticeScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { LeaderboardScreen } from './screens/LeaderboardScreen';

const TOKEN_STORAGE_KEY = 'codepulse_session_token';

type ActiveTab = 'learn' | 'leaderboard' | 'profile';

interface ActiveLessonState {
  lesson: LessonDetail;
  sessionId: string;
  isReplay: boolean;
}

function AppContent() {
  const [token, setToken] = useState<string | null>(() =>
    window.localStorage.getItem(TOKEN_STORAGE_KEY),
  );
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [languages, setLanguages] = useState<LanguageInfo[]>([]);
  const [activeLanguageId, setActiveLanguageId] = useState<LanguageId>('python');
  const [lessons, setLessons] = useState<LessonSummary[]>([]);
  const [languageProgress, setLanguageProgress] = useState<LanguageProgressStats[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);

  const [initializing, setInitializing] = useState(true);
  const [networkError, setNetworkError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [curriculumLoading, setCurriculumLoading] = useState(false);

  const [freezeNotification, setFreezeNotification] = useState(0);
  const [streakBrokenNotification, setStreakBrokenNotification] = useState(false);

  const [activeTab, setActiveTab] = useState<ActiveTab>('learn');
  const [activeLesson, setActiveLesson] = useState<ActiveLessonState | null>(null);
  const [practicingMistakes, setPracticingMistakes] = useState(false);
  const [heartsModalOpen, setHeartsModalOpen] = useState(false);
  const [heartsRefilling, setHeartsRefilling] = useState(false);
  const [heartsModalError, setHeartsModalError] = useState<string | null>(null);
  const [bannerToast, setBannerToast] = useState<string | null>(null);

  const loadWorkspaceData = useCallback(
    async (sessionToken: string, preferredLang?: LanguageId) => {
      setCurriculumLoading(true);
      try {
        const [profRes, currRes, lbRes] = await Promise.all([
          fetchProfile(sessionToken),
          fetchCurriculum(sessionToken, preferredLang),
          fetchLeaderboard(),
        ]);
        setProfile(profRes.profile);
        setLanguageProgress(profRes.languageProgress);
        setFreezeNotification(profRes.notifications.freezeConsumed);
        setStreakBrokenNotification(profRes.notifications.streakBroken);

        setLanguages(currRes.languages);
        setActiveLanguageId(currRes.activeLanguageId);
        setLessons(currRes.lessons);
        setLeaderboard(lbRes.entries);
        setNetworkError(null);
      } finally {
        setCurriculumLoading(false);
      }
    },
    [],
  );

  const bootstrap = useCallback(async () => {
    setInitializing(true);
    setNetworkError(null);
    setAuthError(null);

    try {
      const tg = initTelegramWebApp();
      const tz = detectClientTimezone();

      if (tg.isTelegram && tg.initData) {
        const res = await authTelegram(tg.initData, tz);
        window.localStorage.setItem(TOKEN_STORAGE_KEY, res.token);
        setToken(res.token);
        setProfile(res.profile);
        await loadWorkspaceData(res.token, res.profile.activeLanguageId);
        return;
      }

      const savedToken = window.localStorage.getItem(TOKEN_STORAGE_KEY);
      if (savedToken) {
        try {
          await loadWorkspaceData(savedToken);
          setToken(savedToken);
          return;
        } catch (err) {
          if (err instanceof ApiError && err.status === 401) {
            window.localStorage.removeItem(TOKEN_STORAGE_KEY);
            setToken(null);
          } else {
            throw err;
          }
        }
      }
    } catch (err) {
      if (err instanceof ApiError && (err.status === 0 || err.status >= 500)) {
        setNetworkError(err.message);
      } else if (err instanceof ApiError && err.status === 401) {
        setAuthError(err.message);
      } else {
        setNetworkError('Не удалось подключиться к серверу. Проверь сеть.');
      }
    } finally {
      setInitializing(false);
    }
  }, [loadWorkspaceData]);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  const handleDevLogin = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await authDev(detectClientTimezone());
      window.localStorage.setItem(TOKEN_STORAGE_KEY, res.token);
      setToken(res.token);
      setProfile(res.profile);
      await loadWorkspaceData(res.token, res.profile.activeLanguageId);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Ошибка входа');
    } finally {
      setAuthLoading(false);
    }
  };

  const handlePwaLogin = async (email: string) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await authPwa(email, detectClientTimezone());
      window.localStorage.setItem(TOKEN_STORAGE_KEY, res.token);
      setToken(res.token);
      setProfile(res.profile);
      await loadWorkspaceData(res.token, res.profile.activeLanguageId);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Ошибка входа');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSelectLanguage = async (langId: LanguageId) => {
    if (!token || langId === activeLanguageId) return;
    setActiveLanguageId(langId);
    const updated = await switchLanguage(token, langId);
    setProfile(updated.profile);
    const curr = await fetchCurriculum(token, langId);
    setLessons(curr.lessons);
  };

  const showToast = (msg: string) => {
    setBannerToast(msg);
    window.setTimeout(() => setBannerToast(null), 2600);
  };

  const handleStartLesson = async (lesson: LessonSummary) => {
    if (!token) return;
    if (lesson.status === 'locked') {
      showToast('Сначала заверши предыдущий урок!');
      return;
    }

    setBannerToast(null);
    try {
      const [detail, started] = await Promise.all([
        fetchLessonDetail(token, lesson.id),
        startLessonSession(token, lesson.id),
      ]);
      setProfile(started.profile);
      setActiveLesson({
        lesson: detail,
        sessionId: started.sessionId,
        isReplay: started.isReplay,
      });
    } catch (err) {
      if (err instanceof ApiError && err.code === 'HEARTS_DEPLETED') {
        setHeartsModalError(null);
        setHeartsModalOpen(true);
      } else if (err instanceof ApiError) {
        showToast(err.message);
      }
    }
  };

  const handleRefillWithGems = async () => {
    if (!token) return;
    setHeartsRefilling(true);
    setHeartsModalError(null);
    try {
      const res = await buyShopItem(token, 'refill_hearts');
      setProfile(res.profile);
      setHeartsModalOpen(false);
      showToast('Жизни восстановлены до 5/5!');
    } catch (err) {
      setHeartsModalError(err instanceof Error ? err.message : 'Ошибка восстановления');
    } finally {
      setHeartsRefilling(false);
    }
  };

  const handleLogout = () => {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setProfile(null);
    setActiveLesson(null);
  };

  return (
    <div className="min-h-[100dvh] bg-[#0E131D] flex justify-center">
      <div className="w-full max-w-[430px] min-h-[100dvh] bg-[var(--bg-canvas)] relative shadow-2xl overflow-x-hidden">
        {bannerToast && (
          <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 w-[90%] max-w-[390px] rounded-2xl bg-slate-900/95 text-white px-4 py-3 text-xs font-bold shadow-xl text-center pointer-events-none">
            {bannerToast}
          </div>
        )}

        {initializing ? (
          <div className="min-h-[100dvh] flex flex-col items-center justify-center gap-3">
            <Loader2 className="w-8 h-8 animate-spin text-[var(--accent-cobalt)]" />
            <span className="text-xs font-bold text-slate-500">Загрузка CodePulse...</span>
          </div>
        ) : networkError ? (
          <NetworkRetryScreen
            message={networkError}
            onRetry={bootstrap}
            retrying={initializing}
          />
        ) : !token || !profile ? (
          <AuthScreen
            onDevLogin={handleDevLogin}
            onPwaLogin={handlePwaLogin}
            loading={authLoading}
            error={authError}
          />
        ) : practicingMistakes ? (
          <MistakePracticeScreen
            token={token}
            onCancel={() => setPracticingMistakes(false)}
            onRecovered={async (updatedProfile) => {
              setProfile(updatedProfile);
              setPracticingMistakes(false);
              setHeartsModalOpen(false);
              showToast('Отлично! +1 жизнь восстановлена!');
              await loadWorkspaceData(token, activeLanguageId);
            }}
          />
        ) : activeLesson ? (
          <LessonRunnerScreen
            token={token}
            lesson={activeLesson.lesson}
            sessionId={activeLesson.sessionId}
            isReplay={activeLesson.isReplay}
            profile={profile}
            onUpdateProfile={setProfile}
            onOpenOutOfHearts={() => {
              setActiveLesson(null);
              setHeartsModalError(null);
              setHeartsModalOpen(true);
            }}
            onExit={async () => {
              setActiveLesson(null);
              await loadWorkspaceData(token, activeLanguageId);
            }}
          />
        ) : (
          <>
            {activeTab === 'learn' && (
              <CurriculumMapScreen
                profile={profile}
                languages={languages}
                activeLanguageId={activeLanguageId}
                lessons={lessons}
                loading={curriculumLoading}
                freezeNotification={freezeNotification}
                streakBrokenNotification={streakBrokenNotification}
                onDismissNotification={() => {
                  setFreezeNotification(0);
                  setStreakBrokenNotification(false);
                }}
                onSelectLanguage={handleSelectLanguage}
                onStartLesson={handleStartLesson}
                onOpenHeartsModal={() => {
                  setHeartsModalError(null);
                  setHeartsModalOpen(true);
                }}
              />
            )}

            {activeTab === 'leaderboard' && (
              <LeaderboardScreen
                profile={profile}
                entries={leaderboard}
                onOpenHeartsModal={() => {
                  setHeartsModalError(null);
                  setHeartsModalOpen(true);
                }}
              />
            )}

            {activeTab === 'profile' && (
              <ProfileScreen
                profile={profile}
                languageProgress={languageProgress}
                onOpenHeartsModal={() => {
                  setHeartsModalError(null);
                  setHeartsModalOpen(true);
                }}
                onBuyFreeze={async () => {
                  const res = await buyShopItem(token, 'streak_freeze');
                  setProfile(res.profile);
                }}
                onChangeTimezone={async (tz) => {
                  const res = await updateTimezone(token, tz);
                  setProfile(res.profile);
                }}
                onLogout={handleLogout}
              />
            )}

            <nav className="fixed bottom-0 w-full max-w-[430px] bg-white/95 backdrop-blur-md border-t border-[var(--border-stone)] px-4 py-2 flex items-center justify-around z-30">
              <button
                type="button"
                data-testid="nav-learn"
                onClick={() => setActiveTab('learn')}
                className={`min-h-[48px] px-4 rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold ${
                  activeTab === 'learn'
                    ? 'text-[var(--accent-cobalt)] bg-blue-50'
                    : 'text-slate-500'
                }`}
              >
                <BookOpen className="w-5 h-5" />
                <span>Уроки</span>
              </button>

              <button
                type="button"
                data-testid="nav-leaderboard"
                onClick={async () => {
                  setActiveTab('leaderboard');
                  const lb = await fetchLeaderboard();
                  setLeaderboard(lb.entries);
                }}
                className={`min-h-[48px] px-4 rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold ${
                  activeTab === 'leaderboard'
                    ? 'text-[var(--accent-cobalt)] bg-blue-50'
                    : 'text-slate-500'
                }`}
              >
                <Trophy className="w-5 h-5" />
                <span>Рейтинг</span>
              </button>

              <button
                type="button"
                data-testid="nav-profile"
                onClick={async () => {
                  setActiveTab('profile');
                  const prof = await fetchProfile(token);
                  setProfile(prof.profile);
                  setLanguageProgress(prof.languageProgress);
                }}
                className={`min-h-[48px] px-4 rounded-2xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold ${
                  activeTab === 'profile'
                    ? 'text-[var(--accent-cobalt)] bg-blue-50'
                    : 'text-slate-500'
                }`}
              >
                <User className="w-5 h-5" />
                <span>Профиль</span>
              </button>
            </nav>
          </>
        )}

        {profile && (
          <OutOfHeartsModal
            open={heartsModalOpen}
            profile={profile}
            onClose={() => setHeartsModalOpen(false)}
            onStartMistakePractice={() => {
              setHeartsModalOpen(false);
              setPracticingMistakes(true);
            }}
            onRefillWithGems={handleRefillWithGems}
            refilling={heartsRefilling}
            errorMessage={heartsModalError}
          />
        )}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
