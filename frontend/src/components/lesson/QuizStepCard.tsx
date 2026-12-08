import React from 'react';
import { HelpCircle } from 'lucide-react';
import type { QuizStep } from '../../types/lesson';

interface QuizStepCardProps {
  step: QuizStep;
  selectedOptionId: string | null;
  onSelect: (optionId: string) => void;
  locked: boolean;
}

export const QuizStepCard: React.FC<QuizStepCardProps> = ({
  step,
  selectedOptionId,
  onSelect,
  locked,
}) => {
  return (
    <div className="space-y-4" data-testid="quiz-step-card">
      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-100 text-violet-800 text-xs font-bold">
        <HelpCircle className="w-3.5 h-3.5" />
        <span>Квиз</span>
      </div>

      <h2 className="text-lg font-bold text-slate-900 leading-snug">{step.prompt}</h2>

      {step.codeSnippet && (
        <div className="rounded-2xl bg-[#121620] border border-slate-800 p-3.5 overflow-x-auto shadow-md">
          <pre className="text-[13px] font-mono text-slate-100 leading-relaxed m-0 whitespace-pre">
            {step.codeSnippet}
          </pre>
        </div>
      )}

      <div className="space-y-2.5 pt-1">
        {step.options.map((opt, idx) => {
          const isSelected = selectedOptionId === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              disabled={locked}
              data-testid={`quiz-option-${opt.id}`}
              onClick={() => onSelect(opt.id)}
              className={`tactile-btn w-full min-h-[52px] px-4 py-3 rounded-2xl border-2 text-left flex items-center gap-3 transition ${
                isSelected
                  ? 'bg-blue-50 border-[var(--accent-cobalt)] text-blue-950 shadow-sm'
                  : 'bg-white border-[var(--border-stone)] text-slate-800 hover:border-slate-300'
              }`}
            >
              <span
                className={`w-7 h-7 rounded-lg text-xs font-extrabold flex items-center justify-center shrink-0 ${
                  isSelected
                    ? 'bg-[var(--accent-cobalt)] text-white'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {idx + 1}
              </span>
              <span className={opt.isCode ? 'font-mono text-sm font-semibold' : 'text-sm font-medium'}>
                {opt.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
