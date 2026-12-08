import React, { useEffect, useState } from 'react';
import { Clock, Dumbbell, Gem, HeartCrack, X } from 'lucide-react';
import type { UserProfile } from '../../types/lesson';
import { formatCountdown } from '../hud/TopStatusBar';

interface OutOfHeartsModalProps {
  open: boolean;
  profile: UserProfile;
  onClose: () => void;
  onStartMistakePractice: () => void;
  onRefillWithGems: () => Promise<void>;
  refilling?: boolean;
  errorMessage?: string | null;
}

const HEART_REFILL_COST = 100;

export const OutOfHeartsModal: React.FC<OutOfHeartsModalProps> = ({
  open,
  profile,
  onClose,
  onStartMistakePractice,
  onRefillWithGems,
  refilling,
  errorMessage,
}) => {
  const [countdown, setCountdown] = useState<number>(
    profile.nextHeartInSeconds ?? 4 * 3600,
  );

  useEffect(() => {
    setCountdown(profile.nextHeartInSeconds ?? 4 * 3600);
  }, [profile.nextHeartInSeconds, open]);

  useEffect(() => {
    if (!open || profile.hearts >= 5) return;
    const id = window.setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [open, profile.hearts]);

  if (!open) return null;

  const isZero = profile.hearts === 0;
  const canAffordGems = profile.gems >= HEART_REFILL_COST && profile.hearts < 5;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
      data-testid="out-of-hearts-modal"
    >
      <div className="w-full max-w-[400px] bg-white rounded-3xl p-5 shadow-2xl border border-slate-200">
        <div className="flex items-start justify-between mb-3">
          <div className="w-12 h-12 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center">
            <HeartCrack className="w-6 h-6" />
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть окно"
            className="w-10 h-10 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center hover:bg-slate-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <h3 className="text-xl font-bold text-slate-900 mb-1">
          {isZero ? 'Жизни закончились!' : `Осталось ${profile.hearts} из 5 жизней`}
        </h3>
        <p className="text-sm text-slate-600 mb-5 leading-relaxed">
          {isZero
            ? 'Чтобы продолжить новые уроки, восстанови жизнь одним из способов ниже.'
            : 'Жизни восстанавливаются автоматически по 1 штуке каждые 4 часа.'}
        </p>

        {errorMessage && (
          <div className="mb-3 rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700 font-medium">
            {errorMessage}
          </div>
        )}

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={onStartMistakePractice}
            data-testid="practice-mistakes-btn"
            className="tactile-btn w-full min-h-[54px] px-4 py-3 rounded-2xl bg-[var(--accent-emerald)] border-b-4 border-[var(--accent-emerald-deep)] text-white font-bold flex items-center justify-between text-left"
          >
            <div className="flex items-center gap-3">
              <Dumbbell className="w-5 h-5 shrink-0" />
              <div>
                <div className="text-sm leading-tight">Работа над ошибками</div>
                <div className="text-[11px] text-emerald-50 font-medium">
                  Реши сложные задачи бесплатно
                </div>
              </div>
            </div>
            <span className="px-2 py-1 rounded-lg bg-white/20 text-xs font-extrabold">
              +1 ♥
            </span>
          </button>

          <button
            type="button"
            disabled={!canAffordGems || refilling}
            onClick={onRefillWithGems}
            data-testid="refill-gems-btn"
            className="tactile-btn w-full min-h-[54px] px-4 py-3 rounded-2xl bg-[var(--accent-cobalt)] border-b-4 border-[var(--accent-cobalt-deep)] text-white font-bold flex items-center justify-between text-left disabled:opacity-45"
          >
            <div className="flex items-center gap-3">
              <Gem className="w-5 h-5 shrink-0" />
              <div>
                <div className="text-sm leading-tight">
                  {refilling ? 'Восстанавливаем...' : 'Полный запас жизней'}
                </div>
                <div className="text-[11px] text-sky-100 font-medium">
                  {profile.gems >= HEART_REFILL_COST
                    ? 'Мгновенно до 5/5'
                    : `Нужно ${HEART_REFILL_COST} кристаллов (у тебя ${profile.gems})`}
                </div>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-white/20 text-xs font-extrabold">
              100 💎
            </span>
          </button>

          <div className="rounded-2xl bg-slate-100 border border-slate-200 px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-3 text-slate-700">
              <Clock className="w-5 h-5 text-slate-500" />
              <div>
                <div className="text-xs font-bold">Следующая жизнь через</div>
                <div className="text-sm font-mono font-bold text-slate-900">
                  {profile.hearts >= 5 ? 'Полный запас' : formatCountdown(countdown)}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[38px] px-3 rounded-xl bg-white border border-slate-300 text-xs font-bold text-slate-700"
            >
              Подожду
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
