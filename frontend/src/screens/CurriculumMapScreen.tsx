import React, { useMemo } from 'react';
import {
  Check,
  Clock,
  Cpu,
  Lock,
  Play,
  RotateCcw,
  Server,
  Snowflake,
  Sparkles,
} from 'lucide-react';
import type {
  LanguageId,
  LanguageInfo,
  LessonSummary,
  UserProfile,
} from '../types/lesson';
import { TopStatusBar } from '../components/hud/TopStatusBar';

interface CurriculumMapScreenProps {
  profile: UserProfile;
  languages: LanguageInfo[];
  activeLanguageId: LanguageId;
  lessons: LessonSummary[];
  loading: boolean;
  freezeNotification: number;
  streakBrokenNotification: boolean;
  onDismissNotification: () => void;
  onSelectLanguage: (lang: LanguageId) => void;
  onStartLesson: (lesson: LessonSummary) => void;
  onOpenHeartsModal: () => void;
}

function getLangBadge(id: LanguageId): string {
  switch (id) {
    case 'python':
      return 'PY';
    case 'javascript':
      return 'JS';
    case 'cpp':
      return 'C++';
    case 'rust':
      return 'RS';
  }
}

export const CurriculumMapScreen: React.FC<CurriculumMapScreenProps> = ({
  profile,
  languages,
  activeLanguageId,
  lessons,
  loading,
  freezeNotification,
  streakBrokenNotification,
  onDismissNotification,
  onSelectLanguage,
  onStartLesson,
  onOpenHeartsModal,
}) => {
  const modules = useMemo(() => {
    const grouped = new Map<
      number,
      { moduleIndex: number; moduleTitle: string; lessons: LessonSummary[] }
    >();
    for (const l of lessons) {
      const existing = grouped.get(l.moduleIndex);
      if (existing) {
        existing.lessons.push(l);
      } else {
        grouped.set(l.moduleIndex, {
          moduleIndex: l.moduleIndex,
          moduleTitle: l.moduleTitle,
          lessons: [l],
        });
      }
    }
    return [...grouped.values()].sort((a, b) => a.moduleIndex - b.moduleIndex);
  }, [lessons]);

  const activeLang = languages.find((l) => l.id === activeLanguageId);

  return (
    <div className="pb-24" data-testid="curriculum-screen">
      <TopStatusBar
        profile={profile}
        languages={languages}
        activeLanguageId={activeLanguageId}
        onSelectLanguage={onSelectLanguage}
        onOpenHeartsModal={onOpenHeartsModal}
      />

      <main className="px-4 pt-4 space-y-5">
        {freezeNotification > 0 && (
          <div className="rounded-2xl bg-sky-50 border-2 border-sky-300 p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Snowflake className="w-5 h-5 text-sky-600 shrink-0" />
              <div className="text-xs text-sky-950 font-semibold leading-snug">
                Заморозка спасла ваш ударный режим ({profile.currentStreak} дн.)! Списано: {freezeNotification} шт.
              </div>
            </div>
            <button
              type="button"
              onClick={onDismissNotification}
              className="text-xs font-bold text-sky-700 px-2 py-1"
            >
              Ок
            </button>
          </div>
        )}

        {streakBrokenNotification && (
          <div className="rounded-2xl bg-amber-50 border-2 border-amber-300 p-3.5 flex items-center justify-between gap-3">
            <div className="text-xs text-amber-950 font-semibold leading-snug">
              Серия прервана, начинаем новую! Рекорд ({profile.maxStreak} дн.) сохранён.
            </div>
            <button
              type="button"
              onClick={onDismissNotification}
              className="text-xs font-bold text-amber-800 px-2 py-1"
            >
              Ок
            </button>
          </div>
        )}

        {activeLang && (
          <div className="rounded-2xl bg-white border border-[var(--border-stone)] p-4 shadow-sm flex items-center justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Активный трек
                </span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[10px] font-bold">
                  {activeLang.executionMode === 'client_wasm' ? (
                    <>
                      <Cpu className="w-3 h-3 text-blue-600" />
                      <span>Браузер WASM/Worker</span>
                    </>
                  ) : (
                    <>
                      <Server className="w-3 h-3 text-emerald-600" />
                      <span>Piston Sandbox</span>
                    </>
                  )}
                </span>
              </div>
              <h1 className="text-xl font-extrabold text-slate-900 mt-0.5">{activeLang.title}</h1>
              <p className="text-xs text-slate-600 mt-0.5">{activeLang.description}</p>
            </div>
            <div
              className="w-11 h-11 rounded-2xl shrink-0 flex items-center justify-center text-white font-mono font-extrabold text-sm shadow"
              style={{ backgroundColor: activeLang.accentColor }}
            >
              {getLangBadge(activeLang.id)}
            </div>
          </div>
        )}

        {loading ? (
          <div className="space-y-4">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-24 rounded-3xl bg-white/70 border border-[var(--border-stone)] animate-pulse"
              />
            ))}
          </div>
        ) : (
          <div className="space-y-6">
            {modules.map((mod) => (
              <section key={mod.moduleIndex} className="space-y-3">
                <div className="flex items-center justify-between px-1">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Модуль {mod.moduleIndex}
                    </span>
                    <h2 className="text-base font-extrabold text-slate-900">
                      {mod.moduleTitle}
                    </h2>
                  </div>
                </div>

                <div className="space-y-3 relative">
                  {mod.lessons.map((lesson, idx) => {
                    const isCompleted = lesson.status === 'completed';
                    const isUnlocked = lesson.status === 'unlocked';
                    const isLocked = lesson.status === 'locked';
                    const offsetClass = idx % 2 === 1 ? 'ml-4' : 'mr-4';

                    return (
                      <div key={lesson.id} className={offsetClass}>
                        <button
                          type="button"
                          onClick={() => onStartLesson(lesson)}
                          data-testid={`lesson-card-${lesson.languageId}-${lesson.moduleIndex}-${lesson.lessonIndex}`}
                          data-status={lesson.status}
                          className={`tactile-btn w-full rounded-3xl p-4 text-left border-2 transition flex items-center gap-3.5 ${
                            isCompleted
                              ? 'bg-emerald-50/80 border-emerald-300 border-b-4 border-b-emerald-400'
                              : isUnlocked
                                ? 'bg-white border-blue-500 border-b-4 border-b-blue-700 shadow-md'
                                : 'bg-stone-100 border-stone-200 text-slate-400 opacity-80'
                          }`}
                        >
                          <div
                            className={`w-12 h-12 rounded-2xl shrink-0 flex items-center justify-center font-bold ${
                              isCompleted
                                ? 'bg-emerald-500 text-white'
                                : isUnlocked
                                  ? 'bg-[var(--accent-cobalt)] text-white shadow-sm'
                                  : 'bg-stone-200 text-stone-500'
                            }`}
                          >
                            {isCompleted ? (
                              <Check className="w-6 h-6" />
                            ) : isUnlocked ? (
                              <Play className="w-5 h-5 fill-white ml-0.5" />
                            ) : (
                              <Lock className="w-5 h-5" />
                            )}
                          </div>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-extrabold text-slate-900 truncate">
                                {lesson.lessonIndex}. {lesson.title}
                              </span>
                              <span
                                className={`shrink-0 px-2 py-0.5 rounded-lg text-[11px] font-bold ${
                                  isCompleted
                                    ? 'bg-emerald-200/80 text-emerald-900'
                                    : isUnlocked
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-stone-200 text-stone-500'
                                }`}
                              >
                                {isCompleted ? '+5 XP повтор' : `+${lesson.xpReward} XP`}
                              </span>
                            </div>

                            <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">
                              {isLocked
                                ? 'Заверши предыдущий урок, чтобы разблокировать'
                                : lesson.summary}
                            </p>

                            <div className="flex items-center gap-3 mt-2 text-[11px] font-semibold text-slate-500">
                              <span className="inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" /> ~{lesson.estimatedMinutes} мин
                              </span>
                              <span className="inline-flex items-center gap-1">
                                {isCompleted ? (
                                  <>
                                    <RotateCcw className="w-3 h-3 text-emerald-600" />
                                    <span className="text-emerald-700">Пройден</span>
                                  </>
                                ) : isUnlocked ? (
                                  <>
                                    <Sparkles className="w-3 h-3 text-blue-600" />
                                    <span className="text-blue-700">
                                      {lesson.stepsCount} шагов
                                    </span>
                                  </>
                                ) : (
                                  <span>Закрыт</span>
                                )}
                              </span>
                            </div>
                          </div>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}
      </main>
    </div>
  );
};
