import React, { useMemo } from 'react';
import { Puzzle, RotateCcw } from 'lucide-react';
import type { TapToFillStep } from '../../types/lesson';

interface ParsonsStepCardProps {
  step: TapToFillStep;
  slotTokenIds: Record<string, string | null>;
  onChangeSlotTokens: (next: Record<string, string | null>) => void;
  locked: boolean;
}

export const ParsonsStepCard: React.FC<ParsonsStepCardProps> = ({
  step,
  slotTokenIds,
  onChangeSlotTokens,
  locked,
}) => {
  const tokenById = useMemo(
    () => new Map(step.tokenBank.map((t) => [t.id, t])),
    [step.tokenBank],
  );
  const usedTokenIds = new Set(
    Object.values(slotTokenIds).filter((v): v is string => Boolean(v)),
  );

  const handleTapToken = (tokenId: string) => {
    if (locked || usedTokenIds.has(tokenId)) return;
    const nextEmpty = step.slots.find((s) => !slotTokenIds[s.id]);
    if (!nextEmpty) return;
    onChangeSlotTokens({
      ...slotTokenIds,
      [nextEmpty.id]: tokenId,
    });
  };

  const handleClearSlot = (slotId: string) => {
    if (locked || !slotTokenIds[slotId]) return;
    onChangeSlotTokens({
      ...slotTokenIds,
      [slotId]: null,
    });
  };

  const handleReset = () => {
    if (locked) return;
    const cleared: Record<string, string | null> = {};
    for (const s of step.slots) cleared[s.id] = null;
    onChangeSlotTokens(cleared);
  };

  const segments = step.template.split(/(\{\{slot_[a-zA-Z0-9_]+\}\})/g);

  return (
    <div className="space-y-4" data-testid="parsons-step-card">
      <div className="flex items-center justify-between">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-bold">
          <Puzzle className="w-3.5 h-3.5" />
          <span>Шаг 3 · Сборка из плашек</span>
        </div>
        <button
          type="button"
          onClick={handleReset}
          disabled={locked}
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800 px-2 py-1"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Очистить</span>
        </button>
      </div>

      <h2 className="text-lg font-bold text-slate-900 leading-snug">{step.prompt}</h2>

      <div className="rounded-2xl bg-[#121620] border border-slate-800 p-4 font-mono text-[13px] leading-8 text-slate-100 overflow-x-auto shadow-lg">
        <div className="whitespace-pre-wrap">
          {segments.map((part, idx) => {
            const match = part.match(/^\{\{(slot_[a-zA-Z0-9_]+)\}\}$/);
            if (!match) {
              return <span key={idx}>{part}</span>;
            }
            const slotId = match[1];
            const slotDef = step.slots.find((s) => s.id === slotId);
            const assignedId = slotTokenIds[slotId];
            const assignedToken = assignedId ? tokenById.get(assignedId) : null;

            return (
              <button
                key={`${slotId}-${idx}`}
                type="button"
                disabled={locked}
                data-testid={`parsons-slot-${slotId}`}
                onClick={() => handleClearSlot(slotId)}
                className={`inline-flex items-center justify-center min-w-[68px] h-[30px] px-2.5 mx-1 rounded-lg font-mono text-xs font-bold align-middle transition ${
                  assignedToken
                    ? 'bg-sky-500 text-white border-b-2 border-sky-700 shadow-sm'
                    : 'bg-sky-500/15 border border-dashed border-sky-400/70 text-sky-300'
                }`}
              >
                {assignedToken ? assignedToken.value : slotDef?.placeholder ?? '...'}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <div className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
          Нажми на плашку (осторожно, есть ловушки!)
        </div>
        <div className="flex flex-wrap gap-2">
          {step.tokenBank.map((token) => {
            const used = usedTokenIds.has(token.id);
            return (
              <button
                key={token.id}
                type="button"
                disabled={locked || used}
                data-testid={`parsons-token-${token.id}`}
                data-token-value={token.value}
                onClick={() => handleTapToken(token.id)}
                className={`tactile-btn min-h-[44px] px-4 py-2 rounded-xl font-mono text-sm font-semibold border-2 transition ${
                  used
                    ? 'bg-slate-200 border-slate-200 text-transparent select-none'
                    : 'bg-white border-slate-300 border-b-4 text-slate-900 hover:border-blue-400'
                }`}
              >
                {token.value}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
