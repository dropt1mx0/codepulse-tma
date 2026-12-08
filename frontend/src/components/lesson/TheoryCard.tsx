import React, { useMemo, useState } from 'react';
import { BookOpen, Info, Lightbulb, Lock } from 'lucide-react';
import type { CodeBreakdownItem, TheoryStep } from '../../types/lesson';

function renderLineWithBreakdown(
  line: string,
  items: CodeBreakdownItem[],
  selectedToken: string | null,
  onSelect: (item: CodeBreakdownItem) => void,
) {
  if (!line || items.length === 0) {
    return <span className="whitespace-pre">{line || ' '}</span>;
  }

  // Sort longer tokens first so `std::cout` matches before `cout`, `let mut` before `let`
  const sorted = [...items].sort((a, b) => b.token.length - a.token.length);
  const parts: Array<{ text: string; item?: CodeBreakdownItem }> = [];
  let cursor = 0;

  while (cursor < line.length) {
    let bestIdx = -1;
    let bestItem: CodeBreakdownItem | undefined;
    for (const item of sorted) {
      const idx = line.indexOf(item.token, cursor);
      if (idx !== -1 && (bestIdx === -1 || idx < bestIdx)) {
        bestIdx = idx;
        bestItem = item;
      }
    }

    if (bestIdx === -1 || !bestItem) {
      parts.push({ text: line.slice(cursor) });
      break;
    }

    if (bestIdx > cursor) {
      parts.push({ text: line.slice(cursor, bestIdx) });
    }
    parts.push({ text: bestItem.token, item: bestItem });
    cursor = bestIdx + bestItem.token.length;
  }

  return (
    <span className="whitespace-pre">
      {parts.map((part, idx) => {
        if (!part.item) return <span key={idx}>{part.text}</span>;
        const active = selectedToken === part.item.token;
        return (
          <button
            key={idx}
            type="button"
            onClick={() => onSelect(part.item!)}
            data-testid={`breakdown-token-${part.item.token}`}
            className={`inline px-1 py-0.5 mx-0.5 rounded-md font-mono transition border ${
              active
                ? 'bg-sky-500 text-white border-sky-300 shadow-sm'
                : 'bg-sky-500/15 text-sky-200 border-sky-400/40 hover:bg-sky-500/25 underline decoration-dotted underline-offset-2'
            }`}
          >
            {part.text}
          </button>
        );
      })}
    </span>
  );
}

export const TheoryCard: React.FC<{ step: TheoryStep }> = ({ step }) => {
  const lines = step.codeExample.split('\n');
  const boilerplateSet = useMemo(
    () => new Set(step.boilerplateLines ?? []),
    [step.boilerplateLines],
  );
  const [selectedBreakdown, setSelectedBreakdown] = useState<CodeBreakdownItem | null>(
    step.codeBreakdown[0] ?? null,
  );

  return (
    <div className="space-y-4" data-testid="theory-step-card">
      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-100 text-blue-800 text-xs font-bold">
        <BookOpen className="w-3.5 h-3.5" />
        <span>Шаг 1 · Теория с разбором</span>
      </div>

      <h2 className="text-xl font-bold text-slate-900 leading-snug">{step.title}</h2>
      <p className="text-[15px] text-slate-700 leading-relaxed">{step.body}</p>

      <div className="rounded-2xl bg-[#121620] border border-slate-800 overflow-hidden shadow-lg">
        <div className="px-3.5 py-2 bg-[#1A202E] border-b border-slate-800 flex items-center justify-between text-[11px] text-slate-300 font-medium">
          <span>Нажми на подсвеченный токен для разбора</span>
          {boilerplateSet.size > 0 && (
            <span className="inline-flex items-center gap-1 text-slate-400">
              <Lock className="w-3 h-3" /> каркас приглушён
            </span>
          )}
        </div>

        <pre className="text-xs sm:text-[13px] font-mono leading-relaxed m-0 p-3.5 overflow-x-auto">
          {lines.map((line, i) => {
            const lineNo = i + 1;
            const isBoilerplate = boilerplateSet.has(lineNo);
            return (
              <div
                key={lineNo}
                className={`flex items-center gap-3 px-2 py-0.5 rounded ${
                  isBoilerplate ? 'opacity-55 bg-slate-900/50' : ''
                }`}
              >
                <span className="text-slate-500 select-none w-4 text-right shrink-0">
                  {lineNo}
                </span>
                <div className="flex-1 text-slate-100">
                  {renderLineWithBreakdown(
                    line,
                    step.codeBreakdown,
                    selectedBreakdown?.token ?? null,
                    setSelectedBreakdown,
                  )}
                </div>
                {isBoilerplate && (
                  <span className="text-[10px] text-slate-500 font-sans shrink-0">
                    каркас
                  </span>
                )}
              </div>
            );
          })}
        </pre>

        {selectedBreakdown && (
          <div
            className="mx-3 mb-3 rounded-xl bg-sky-950/70 border border-sky-400/40 p-3 flex items-start gap-2.5"
            data-testid="code-breakdown-popover"
          >
            <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
            <div className="text-xs leading-relaxed">
              <div className="font-bold text-sky-200">
                <code className="font-mono text-white">{selectedBreakdown.token}</code> ·{' '}
                {selectedBreakdown.role}
              </div>
              <div className="text-slate-200 mt-0.5">{selectedBreakdown.explanation}</div>
            </div>
          </div>
        )}
      </div>

      {step.tip && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200/90 p-3.5 flex items-start gap-2.5">
          <Lightbulb className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <p className="text-xs text-amber-900 leading-relaxed font-medium">{step.tip}</p>
        </div>
      )}
    </div>
  );
};
