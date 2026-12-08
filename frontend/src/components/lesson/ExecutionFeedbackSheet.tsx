import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Heart,
  ServerCrash,
  XCircle,
} from 'lucide-react';
import type { ExecutionResult } from '../../types/lesson';

interface ExecutionFeedbackSheetProps {
  passed: boolean;
  message: string;
  heartsLost: number;
  executionResult?: ExecutionResult;
  currentHearts: number;
  isReplay: boolean;
  isLastStep: boolean;
  onContinue: () => void;
  onDismissError: () => void;
  onOutOfHearts: () => void;
}

export const ExecutionFeedbackSheet: React.FC<ExecutionFeedbackSheetProps> = ({
  passed,
  message,
  heartsLost,
  executionResult,
  currentHearts,
  isReplay,
  isLastStep,
  onContinue,
  onDismissError,
  onOutOfHearts,
}) => {
  const status = executionResult?.status;
  const isConstraint = !passed && status === 'CONSTRAINT_VIOLATION';
  const isSandboxErr = !passed && status === 'SANDBOX_ERROR';

  if (passed) {
    return (
      <div
        className="rounded-3xl bg-emerald-50 border-2 border-emerald-400 p-4 space-y-3 shadow-lg"
        data-testid="feedback-accepted"
      >
        <div className="flex items-start gap-3">
          <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <div className="text-sm font-extrabold text-emerald-950">Отлично!</div>
            <p className="text-xs text-emerald-800 mt-0.5 leading-relaxed">{message}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onContinue}
          data-testid="feedback-continue-btn"
          className="tactile-btn w-full min-h-[50px] rounded-2xl bg-[var(--accent-emerald)] border-b-4 border-[var(--accent-emerald-deep)] text-white font-bold text-sm"
        >
          {isLastStep ? 'Завершить урок' : 'Далее'}
        </button>
      </div>
    );
  }

  const containerStyle = isConstraint
    ? 'bg-amber-50 border-amber-400'
    : isSandboxErr
      ? 'bg-slate-100 border-slate-400'
      : 'bg-rose-50 border-rose-400';

  const titleColor = isConstraint
    ? 'text-amber-950'
    : isSandboxErr
      ? 'text-slate-900'
      : 'text-rose-950';

  const textColor = isConstraint
    ? 'text-amber-900'
    : isSandboxErr
      ? 'text-slate-700'
      : 'text-rose-800';

  return (
    <div
      className={`rounded-3xl border-2 p-4 space-y-3 shadow-lg ${containerStyle}`}
      data-testid="feedback-error"
      data-status={status ?? 'ERROR'}
    >
      <div className="flex items-start gap-3">
        {isSandboxErr ? (
          <ServerCrash className="w-6 h-6 text-slate-600 shrink-0 mt-0.5" />
        ) : isConstraint ? (
          <AlertTriangle className="w-6 h-6 text-amber-700 shrink-0 mt-0.5" />
        ) : (
          <XCircle className="w-6 h-6 text-rose-600 shrink-0 mt-0.5" />
        )}
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className={`text-sm font-extrabold ${titleColor}`}>
              {status === 'SYNTAX_ERROR'
                ? 'Ошибка синтаксиса'
                : status === 'RUNTIME_ERROR'
                  ? executionResult?.exceptionType || 'Ошибка выполнения'
                  : status === 'WRONG_ANSWER'
                    ? 'Неверный вывод теста'
                    : status === 'TIME_LIMIT_EXCEEDED'
                      ? 'Превышено время (3 сек)'
                      : status === 'MEMORY_LIMIT_EXCEEDED'
                        ? 'Превышен лимит памяти (128 МБ)'
                        : status === 'CONSTRAINT_VIOLATION'
                          ? 'Предупреждение условия'
                          : status === 'SANDBOX_ERROR'
                            ? 'Песочница временно недоступна'
                            : 'Неверный ответ'}
            </span>

            {heartsLost > 0 ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-200/80 text-rose-800 text-[11px] font-bold">
                -{heartsLost} <Heart className="w-3 h-3 fill-rose-600" />
              </span>
            ) : (
              <span
                className={`px-2 py-0.5 rounded-lg text-[11px] font-bold ${
                  isSandboxErr
                    ? 'bg-slate-200 text-slate-800'
                    : 'bg-amber-200/70 text-amber-900'
                }`}
              >
                {isReplay ? 'Повтор · 0 ♥' : 'Жизнь не списана'}
              </span>
            )}
          </div>

          {executionResult?.lineNumber && (
            <div className="text-[11px] font-mono font-bold text-rose-700 mt-0.5">
              Строка {executionResult.lineNumber}
            </div>
          )}

          <p className={`text-xs mt-1 leading-relaxed ${textColor}`}>{message}</p>

          {executionResult?.failedTest && (
            <div className="mt-2.5 rounded-xl bg-white/95 border border-rose-200 p-2.5 font-mono text-[11px] space-y-1 text-slate-800">
              <div>
                <span className="text-slate-500">Входные данные:</span>{' '}
                <span className="font-semibold">{executionResult.failedTest.input}</span>
              </div>
              <div>
                <span className="text-emerald-700">Ожидалось:</span>{' '}
                <span className="font-bold">{executionResult.failedTest.expected}</span>
              </div>
              <div>
                <span className="text-rose-700">Ваш вывод:</span>{' '}
                <span className="font-bold">{executionResult.failedTest.actual}</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {!isReplay && currentHearts === 0 ? (
        <button
          type="button"
          onClick={onOutOfHearts}
          data-testid="feedback-out-of-hearts-btn"
          className="tactile-btn w-full min-h-[50px] rounded-2xl bg-[var(--accent-crimson)] border-b-4 border-[var(--accent-crimson-deep)] text-white font-bold text-sm"
        >
          Жизни закончились — восстановить
        </button>
      ) : (
        <button
          type="button"
          onClick={onDismissError}
          data-testid="feedback-retry-btn"
          className={`tactile-btn w-full min-h-[48px] rounded-2xl border-b-4 text-white font-bold text-sm ${
            isConstraint
              ? 'bg-[var(--accent-amber)] border-[var(--accent-amber-deep)]'
              : isSandboxErr
                ? 'bg-slate-700 border-slate-900'
                : 'bg-[var(--accent-crimson)] border-[var(--accent-crimson-deep)]'
          }`}
        >
          {isSandboxErr ? 'Повторить отправку' : 'Исправить'}
        </button>
      )}
    </div>
  );
};
