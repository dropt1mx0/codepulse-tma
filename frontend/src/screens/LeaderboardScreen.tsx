import React from 'react';
import { Crown, Flame, Trophy } from 'lucide-react';
import type { LeaderboardEntry, UserProfile } from '../types/lesson';
import { TopStatusBar } from '../components/hud/TopStatusBar';

interface LeaderboardScreenProps {
  profile: UserProfile;
  entries: LeaderboardEntry[];
  onOpenHeartsModal: () => void;
}

export const LeaderboardScreen: React.FC<LeaderboardScreenProps> = ({
  profile,
  entries,
  onOpenHeartsModal,
}) => {
  return (
    <div className="pb-24" data-testid="leaderboard-screen">
      <TopStatusBar profile={profile} onOpenHeartsModal={onOpenHeartsModal} />

      <main className="px-4 pt-5 space-y-4">
        <div className="rounded-3xl bg-slate-900 text-white p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] uppercase tracking-wider text-sky-300 font-bold">
              Еженедельная лига
            </div>
            <h1 className="text-xl font-extrabold mt-0.5">Лидерборд XP</h1>
          </div>
          <Trophy className="w-8 h-8 text-amber-400" />
        </div>

        <div className="space-y-2">
          {entries.map((entry) => {
            const isSelf = entry.userId === profile.id;
            return (
              <div
                key={entry.userId}
                className={`rounded-2xl p-3.5 border flex items-center gap-3 ${
                  isSelf
                    ? 'bg-blue-50 border-blue-400 shadow-sm'
                    : 'bg-white border-[var(--border-stone)]'
                }`}
              >
                <div
                  className={`w-8 h-8 rounded-xl flex items-center justify-center font-extrabold text-xs shrink-0 ${
                    entry.rank === 1
                      ? 'bg-amber-400 text-amber-950'
                      : entry.rank === 2
                        ? 'bg-slate-300 text-slate-900'
                        : entry.rank === 3
                          ? 'bg-orange-300 text-orange-950'
                          : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {entry.rank === 1 ? <Crown className="w-4 h-4" /> : entry.rank}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="text-sm font-bold text-slate-900 truncate">
                    {entry.displayName} {isSelf && '(Ты)'}
                  </div>
                  <div className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                    <Flame className="w-3 h-3 text-amber-500 fill-amber-500" />
                    <span>{entry.currentStreak} дн.</span>
                  </div>
                </div>

                <div className="font-mono font-extrabold text-sm text-violet-700">
                  {entry.xp} XP
                </div>
              </div>
            );
          })}
        </div>
      </main>
    </div>
  );
};
