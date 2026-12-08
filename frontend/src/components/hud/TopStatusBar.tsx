import React, { useEffect, useState } from 'react';
import { Flame, Gem, Heart, Zap } from 'lucide-react';
import type { LanguageId, LanguageInfo, UserProfile } from '../../types/lesson';

interface TopStatusBarProps {
  profile: UserProfile;
  languages?: LanguageInfo[];
  activeLanguageId?: LanguageId;
  onSelectLanguage?: (lang: LanguageId) => void;
  onOpenHeartsModal?: () => void;
}

export function formatCountdown(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const TopStatusBar: React.FC<TopStatusBarProps> = ({
  profile,
  languages,
  activeLanguageId,
  onSelectLanguage,
  onOpenHeartsModal,
}) => {
  const [countdown, setCountdown] = useState<number | null>(profile.nextHeartInSeconds);

  useEffect(() => {
    setCountdown(profile.nextHeartInSeconds);
  }, [profile.nextHeartInSeconds, profile.hearts]);

  useEffect(() => {
    if (countdown === null || countdown <= 0) return;
    const id = window.setInterval(() => {
      setCountdown((prev) => (prev !== null && prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [countdown !== null]);

  return (
    <header className="sticky top-0 z-30 bg-[var(--bg-canvas)]/95 backdrop-blur-md border-b border-[var(--border-stone)] px-4 pt-3 pb-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <div className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-100/90 border border-amber-300/80 text-amber-800 font-bold text-xs">
            <Flame
              className={`w-4 h-4 ${
                profile.currentStreak > 0 ? 'fill-amber-500 text-amber-600' : 'text-amber-500'
              }`}
            />
            <span data-testid="hud-streak">{profile.currentStreak}</span>
          </div>

          <div className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-sky-100/90 border border-sky-300/80 text-sky-800 font-bold text-xs">
            <Gem className="w-3.5 h-3.5 fill-sky-500 text-sky-600" />
            <span data-testid="hud-gems">{profile.gems}</span>
          </div>

          <div className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-violet-100/90 border border-violet-300/80 text-violet-800 font-bold text-xs">
            <Zap className="w-3.5 h-3.5 fill-violet-500 text-violet-600" />
            <span data-testid="hud-xp">{profile.xp}</span>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenHeartsModal}
          data-testid="hud-hearts-btn"
          className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-xl bg-rose-100/90 border border-rose-300 text-rose-700 font-bold text-xs active:scale-95 transition"
        >
          <Heart className="w-4 h-4 fill-rose-500 text-rose-600" />
          <span data-testid="hud-hearts">{profile.hearts}/5</span>
          {profile.hearts < 5 && countdown !== null && (
            <span className="text-[10px] font-mono text-rose-600/90 ml-0.5">
              {formatCountdown(countdown)}
            </span>
          )}
        </button>
      </div>

      {languages && languages.length > 0 && onSelectLanguage && (
        <div className="flex items-center gap-2 mt-2.5 overflow-x-auto no-scrollbar pb-0.5">
          {languages.map((lang) => {
            const active = lang.id === activeLanguageId;
            return (
              <button
                key={lang.id}
                type="button"
                data-testid={`lang-pill-${lang.id}`}
                onClick={() => onSelectLanguage(lang.id)}
                className={`shrink-0 min-h-[36px] px-3.5 py-1.5 rounded-xl text-xs font-bold border transition ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                    : 'bg-white text-slate-700 border-[var(--border-stone)] hover:bg-slate-50'
                }`}
              >
                {lang.title}
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
};
