import React, { useState } from 'react';
import { Award, Flame, Gem, Globe, LogOut, Snowflake, Zap } from 'lucide-react';
import type { LanguageProgressStats, UserProfile } from '../types/lesson';
import { TopStatusBar } from '../components/hud/TopStatusBar';

interface ProfileScreenProps {
  profile: UserProfile;
  languageProgress: LanguageProgressStats[];
  onBuyFreeze: () => Promise<void>;
  onChangeTimezone: (tz: string) => Promise<void>;
  onLogout: () => void;
  onOpenHeartsModal: () => void;
}

const POPULAR_TIMEZONES = [
  'Europe/Kyiv',
  'Europe/Moscow',
  'Europe/London',
  'Asia/Almaty',
  'Asia/Tbilisi',
  'Asia/Dubai',
  'Asia/Tokyo',
  'America/New_York',
  'UTC',
];

const FREEZE_COST = 50;

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  profile,
  languageProgress,
  onBuyFreeze,
  onChangeTimezone,
  onLogout,
  onOpenHeartsModal,
}) => {
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [selectedTz, setSelectedTz] = useState(profile.timezone);

  const tzList = POPULAR_TIMEZONES.includes(profile.timezone)
    ? POPULAR_TIMEZONES
    : [profile.timezone, ...POPULAR_TIMEZONES];

  const handleBuyFreeze = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      await onBuyFreeze();
      setStatusMsg('Заморозка стрика добавлена в инвентарь!');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Не удалось купить заморозку');
    } finally {
      setBusy(false);
    }
  };

  const handleTzSave = async (nextTz: string) => {
    setSelectedTz(nextTz);
    setBusy(true);
    setStatusMsg(null);
    try {
      await onChangeTimezone(nextTz);
      setStatusMsg(`Часовой пояс обновлён на ${nextTz}`);
    } catch (err) {
      setSelectedTz(profile.timezone);
      setStatusMsg(err instanceof Error ? err.message : 'Не удалось сменить часовой пояс');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="pb-24" data-testid="profile-screen">
      <TopStatusBar profile={profile} onOpenHeartsModal={onOpenHeartsModal} />

      <main className="px-4 pt-5 space-y-4">
        <section className="rounded-3xl bg-white border border-[var(--border-stone)] p-4 flex items-center gap-3.5 shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-slate-900 text-white font-display font-extrabold text-xl flex items-center justify-center shrink-0">
            {(profile.displayName || 'C').slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-extrabold text-slate-900 truncate">
              {profile.displayName}
            </h1>
            <p className="text-xs text-slate-500 truncate">
              {profile.username
                ? `@${profile.username}`
                : profile.email || `ID: ${profile.telegramId ?? 'PWA'}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            aria-label="Выйти из аккаунта"
            className="w-10 h-10 rounded-xl bg-slate-100 text-slate-600 flex items-center justify-center hover:bg-slate-200"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </section>

        {statusMsg && (
          <div className="rounded-2xl bg-blue-50 border border-blue-200 px-3.5 py-2.5 text-xs font-semibold text-blue-900">
            {statusMsg}
          </div>
        )}

        <section className="grid grid-cols-2 gap-3">
          <div className="rounded-3xl bg-amber-50 border-2 border-amber-200 p-4">
            <div className="flex items-center gap-1.5 text-amber-700 text-xs font-bold">
              <Flame className="w-4 h-4 fill-amber-500" />
              <span>Текущий стрик</span>
            </div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1" data-testid="profile-streak">
              {profile.currentStreak} дн.
            </div>
            <div className="text-[11px] text-amber-800/80 font-medium mt-0.5 flex items-center gap-1">
              <Award className="w-3.5 h-3.5" /> Рекорд: {profile.maxStreak} дн.
            </div>
          </div>

          <div className="rounded-3xl bg-violet-50 border-2 border-violet-200 p-4">
            <div className="flex items-center gap-1.5 text-violet-700 text-xs font-bold">
              <Zap className="w-4 h-4 fill-violet-500" />
              <span>Всего опыта</span>
            </div>
            <div className="text-2xl font-extrabold text-slate-900 mt-1" data-testid="profile-xp">
              {profile.xp} XP
            </div>
            <div className="text-[11px] text-violet-800/80 font-medium mt-0.5 flex items-center gap-1">
              <Gem className="w-3.5 h-3.5" /> Кристаллы: {profile.gems}
            </div>
          </div>
        </section>

        <section className="rounded-3xl bg-white border border-[var(--border-stone)] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-sky-100 text-sky-600 flex items-center justify-center">
                <Snowflake className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  Заморозка стрика ({profile.streakFreezes}/{profile.maxStreakFreezes})
                </h2>
                <p className="text-[11px] text-slate-500">
                  Автоматически спасёт серию при пропуске дня
                </p>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={
              busy ||
              profile.streakFreezes >= profile.maxStreakFreezes ||
              profile.gems < FREEZE_COST
            }
            onClick={handleBuyFreeze}
            data-testid="buy-freeze-btn"
            className="tactile-btn w-full min-h-[46px] rounded-2xl bg-sky-500 border-b-4 border-sky-700 text-white text-xs font-bold disabled:opacity-45"
          >
            {profile.streakFreezes >= profile.maxStreakFreezes
              ? 'Максимум заморозок (2/2)'
              : `Купить заморозку за ${FREEZE_COST} 💎`}
          </button>
        </section>

        <section className="rounded-3xl bg-white border border-[var(--border-stone)] p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
            <Globe className="w-4 h-4 text-slate-500" />
            <span>Часовой пояс для стрика</span>
          </div>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            Новый день засчитывается по твоему локальному времени. Смена доступна не чаще 1 раза в 24 часа.
          </p>
          <select
            value={selectedTz}
            disabled={busy || !profile.timezoneCanChange}
            onChange={(e) => handleTzSave(e.target.value)}
            data-testid="timezone-select"
            className="w-full min-h-[46px] px-3 rounded-xl bg-slate-50 border border-[var(--border-stone)] text-sm font-semibold text-slate-900 disabled:opacity-60"
          >
            {tzList.map((tz) => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
          {!profile.timezoneCanChange && (
            <div className="text-[11px] text-amber-700 font-semibold">
              Ограничение 24 часа активно после недавней смены часового пояса.
            </div>
          )}
        </section>

        <section className="rounded-3xl bg-white border border-[var(--border-stone)] p-4 space-y-3">
          <h2 className="text-sm font-extrabold text-slate-900">Прогресс по языкам</h2>
          <div className="space-y-3">
            {languageProgress.map((lp) => {
              const pct =
                lp.totalLessons > 0
                  ? Math.round((lp.completedLessons / lp.totalLessons) * 100)
                  : 0;
              return (
                <div key={lp.languageId} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-slate-800">{lp.title}</span>
                    <span className="text-slate-500">
                      {lp.completedLessons} / {lp.totalLessons} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${pct}%`,
                        backgroundColor: lp.accentColor || '#2563EB',
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
};
