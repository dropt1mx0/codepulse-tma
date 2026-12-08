import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bug,
  Flame,
  Gem,
  Heart,
  HelpCircle,
  Loader2,
  Play,
  RotateCcw,
  Snowflake,
  Trophy,
  X,
} from 'lucide-react';
import type {
  BugFixStep,
  CodeSlotStep,
  ExecutionResult,
  LessonDetail,
  QuizStep,
  TapToFillStep,
  UserProfile,
} from '../types/lesson';
import {
  checkLessonStep,
  completeLessonSession,
  type CompleteLessonResponse,
} from '../services/api';
import { executeCodeStep } from '../execution/executionEngine';
import { assembleCodeFromSlots } from '../components/editor/scaffoldUtils';
import { CodeSlotEditor } from '../components/editor/CodeScaffoldEditor';
import { TheoryCard } from '../components/lesson/TheoryCard';
import { QuizStepCard } from '../components/lesson/QuizStepCard';
import { ParsonsStepCard } from '../components/lesson/ParsonsStepCard';
import { ExecutionFeedbackSheet } from '../components/lesson/ExecutionFeedbackSheet';
import { syncTelegramBackButton, triggerHaptic } from '../services/telegram';

interface LessonRunnerScreenProps {
  token: string;
  lesson: LessonDetail;
  sessionId: string;
  isReplay: boolean;
  profile: UserProfile;
  onUpdateProfile: (profile: UserProfile) => void;
  onExit: (didComplete?: boolean) => void;
  onOpenOutOfHearts: () => void;
}

interface StepFeedbackState {
  passed: boolean;
  message: string;
  heartsLost: number;
  executionResult?: ExecutionResult;
}

export const LessonRunnerScreen: React.FC<LessonRunnerScreenProps> = ({
  token,
  lesson,
  sessionId,
  isReplay,
  profile,
  onUpdateProfile,
  onExit,
  onOpenOutOfHearts,
}) => {
  const steps = lesson.content.steps;
  const [stepIdx, setStepIdx] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [feedback, setFeedback] = useState<StepFeedbackState | null>(null);
  const [completionResult, setCompletionResult] =
    useState<CompleteLessonResponse | null>(null);
  const startedAtRef = useRef<number>(Date.now());

  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [tapTokenIds, setTapTokenIds] = useState<Record<string, string | null>>({});
  const [codeSlotValues, setCodeSlotValues] = useState<Record<string, string>>({});

  const currentStep = steps[stepIdx];
  const isLastStep = stepIdx === steps.length - 1;

  useEffect(() => {
    return syncTelegramBackButton(true, () => onExit(false));
  }, [onExit]);

  useEffect(() => {
    setSelectedOptionId(null);
    setShowHint(false);
    setFeedback(null);
    if (currentStep?.type === 'tap_to_fill') {
      const init: Record<string, string | null> = {};
      for (const s of currentStep.slots) init[s.id] = null;
      setTapTokenIds(init);
    } else if (currentStep?.type === 'bug_fix' || currentStep?.type === 'code_slot') {
      const init: Record<string, string> = {};
      for (const s of currentStep.slots) init[s.id] = s.initialValue ?? '';
      setCodeSlotValues(init);
    }
  }, [stepIdx, currentStep?.id]);

  const tapSlotValues = useMemo(() => {
    if (currentStep?.type !== 'tap_to_fill') return {};
    const tokenMap = new Map(currentStep.tokenBank.map((t) => [t.id, t.value]));
    const mapped: Record<string, string> = {};
    for (const s of currentStep.slots) {
      const tid = tapTokenIds[s.id];
      mapped[s.id] = tid ? tokenMap.get(tid) ?? '' : '';
    }
    return mapped;
  }, [currentStep, tapTokenIds]);

  const handleCheckStep = async () => {
    if (!currentStep || submitting) return;
    setSubmitting(true);
    triggerHaptic('light');

    try {
      if (currentStep.type === 'theory') {
        const res = await checkLessonStep(token, lesson.id, {
          sessionId,
          stepId: currentStep.id,
        });
        onUpdateProfile(res.profile);
        setFeedback({ passed: true, message: res.message, heartsLost: 0 });
        return;
      }

      if (currentStep.type === 'quiz') {
        const res = await checkLessonStep(token, lesson.id, {
          sessionId,
          stepId: currentStep.id,
          selectedOptionId: selectedOptionId ?? undefined,
        });
        onUpdateProfile(res.profile);
        triggerHaptic(res.passed ? 'success' : 'error');
        setFeedback({
          passed: res.passed,
          message: res.message,
          heartsLost: res.heartsLost,
        });
        return;
      }

      if (currentStep.type === 'tap_to_fill') {
        const res = await checkLessonStep(token, lesson.id, {
          sessionId,
          stepId: currentStep.id,
          slotValues: tapSlotValues,
        });
        onUpdateProfile(res.profile);
        triggerHaptic(res.passed ? 'success' : 'error');
        setFeedback({
          passed: res.passed,
          message: res.message,
          heartsLost: res.heartsLost,
          executionResult: res.executionResult,
        });
        return;
      }

      if (currentStep.type === 'bug_fix' || currentStep.type === 'code_slot') {
        const codeStep = currentStep as BugFixStep | CodeSlotStep;
        const assembledCode = assembleCodeFromSlots(codeStep.template, codeSlotValues);

        const execResult = await executeCodeStep({
          languageId: lesson.languageId,
          lessonId: lesson.id,
          stepIndex: stepIdx,
          stepId: codeStep.id,
          sessionId,
          userCode: assembledCode,
          slotValues: codeSlotValues,
          tests: codeStep.tests,
          constraints: codeStep.constraints,
          authToken: token,
        });

        // For server_sandbox (C++/Rust), /api/v1/code/execute already handled step recording & hearts
        if (lesson.languageId === 'cpp' || lesson.languageId === 'rust') {
          if (execResult.profile) {
            onUpdateProfile(execResult.profile);
          }
          const passed = execResult.status === 'ACCEPTED';
          triggerHaptic(
            passed
              ? 'success'
              : execResult.status === 'CONSTRAINT_VIOLATION'
                ? 'warning'
                : 'error',
          );
          setFeedback({
            passed,
            message: execResult.message,
            heartsLost: execResult.heartsLost ?? 0,
            executionResult: execResult.executionResult ?? execResult,
          });
          return;
        }

        // For client_wasm (Python/JS), persist result and evaluate constraints/hearts on server
        const res = await checkLessonStep(token, lesson.id, {
          sessionId,
          stepId: codeStep.id,
          slotValues: codeSlotValues,
          clientResult: execResult,
        });
        onUpdateProfile(res.profile);
        const finalStatus = (res.executionResult ?? execResult).status;
        triggerHaptic(
          res.passed
            ? 'success'
            : finalStatus === 'CONSTRAINT_VIOLATION'
              ? 'warning'
              : 'error',
        );
        setFeedback({
          passed: res.passed,
          message: res.message,
          heartsLost: res.heartsLost,
          executionResult: res.executionResult ?? execResult,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ошибка проверки шага.';
      setFeedback({
        passed: false,
        message: msg,
        heartsLost: 0,
        executionResult: {
          status: 'SANDBOX_ERROR',
          message: msg,
          durationMs: 0,
        },
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleAdvance = async () => {
    if (!isLastStep) {
      setStepIdx((prev) => prev + 1);
      return;
    }

    setSubmitting(true);
    try {
      const durationMs = Math.max(1000, Date.now() - startedAtRef.current);
      const res = await completeLessonSession(token, lesson.id, sessionId, durationMs);
      onUpdateProfile(res.profile);
      triggerHaptic('success');
      setCompletionResult(res);
    } finally {
      setSubmitting(false);
    }
  };

  const isActionDisabled = useMemo(() => {
    if (submitting) return true;
    if (!currentStep) return true;
    if (currentStep.type === 'quiz') return !selectedOptionId;
    if (currentStep.type === 'tap_to_fill') {
      return currentStep.slots.some((s) => !tapTokenIds[s.id]);
    }
    if (currentStep.type === 'bug_fix' || currentStep.type === 'code_slot') {
      return currentStep.slots.some((s) => !(codeSlotValues[s.id] ?? '').trim());
    }
    return false;
  }, [submitting, currentStep, selectedOptionId, tapTokenIds, codeSlotValues]);

  if (completionResult) {
    return (
      <div
        className="min-h-[100dvh] bg-[var(--bg-canvas)] flex flex-col justify-between p-6"
        data-testid="lesson-complete-screen"
      >
        <div className="pt-10 text-center space-y-4">
          <div className="w-20 h-20 mx-auto rounded-3xl bg-amber-100 border-2 border-amber-300 text-amber-600 flex items-center justify-center shadow-lg">
            <Trophy className="w-10 h-10" />
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900">
            {completionResult.isReplay ? 'Урок закреплён!' : 'Урок пройден!'}
          </h1>
          <p className="text-sm text-slate-600">{lesson.title}</p>

          <div className="grid grid-cols-3 gap-2.5 pt-3">
            <div className="rounded-2xl bg-white border border-[var(--border-stone)] p-3">
              <div className="text-[11px] font-bold text-slate-400 uppercase">Опыт</div>
              <div
                className="text-lg font-extrabold text-violet-600 mt-0.5"
                data-testid="earned-xp"
              >
                +{completionResult.xpEarned} XP
              </div>
            </div>
            <div className="rounded-2xl bg-white border border-[var(--border-stone)] p-3">
              <div className="text-[11px] font-bold text-slate-400 uppercase">Стрик</div>
              <div className="text-lg font-extrabold text-amber-600 mt-0.5 inline-flex items-center gap-1">
                <Flame className="w-4 h-4 fill-amber-500" />
                {completionResult.profile.currentStreak}
              </div>
            </div>
            <div className="rounded-2xl bg-white border border-[var(--border-stone)] p-3">
              <div className="text-[11px] font-bold text-slate-400 uppercase">Гемы</div>
              <div className="text-lg font-extrabold text-sky-600 mt-0.5 inline-flex items-center gap-1">
                <Gem className="w-4 h-4 fill-sky-500" />+{completionResult.gemsEarned}
              </div>
            </div>
          </div>

          {completionResult.freezeConsumed > 0 && (
            <div className="rounded-2xl bg-sky-50 border-2 border-sky-300 px-4 py-3 text-xs font-bold text-sky-900 flex items-center justify-center gap-2">
              <Snowflake className="w-4 h-4 text-sky-600 shrink-0" />
              <span>Заморозка спасла ваш ударный режим!</span>
            </div>
          )}

          {completionResult.streakBroken && (
            <div className="rounded-2xl bg-amber-50 border border-amber-300 px-4 py-3 text-xs font-bold text-amber-900">
              Серия прервана, начинаем новую! Рекорд: {completionResult.profile.maxStreak} дн.
            </div>
          )}

          {completionResult.streakIncremented &&
            completionResult.freezeConsumed === 0 &&
            !completionResult.streakBroken && (
              <div className="rounded-2xl bg-amber-50 border border-amber-300 px-4 py-3 text-xs font-bold text-amber-900">
                Ежедневная серия продлена до {completionResult.profile.currentStreak} дн.!
              </div>
            )}
        </div>

        <button
          type="button"
          onClick={() => onExit(true)}
          data-testid="lesson-complete-done-btn"
          className="tactile-btn w-full min-h-[54px] rounded-2xl bg-[var(--accent-cobalt)] border-b-4 border-[var(--accent-cobalt-deep)] text-white font-bold text-base"
        >
          Вернуться к карте уроков
        </button>
      </div>
    );
  }

  return (
    <div
      className="min-h-[100dvh] bg-[var(--bg-canvas)] flex flex-col justify-between"
      data-testid="lesson-runner-screen"
    >
      <header className="px-4 pt-3 pb-2 flex items-center gap-3 bg-[var(--bg-canvas)] sticky top-0 z-20">
        <button
          type="button"
          onClick={() => onExit(false)}
          aria-label="Выйти из урока"
          data-testid="exit-lesson-btn"
          className="w-10 h-10 rounded-xl bg-white border border-[var(--border-stone)] text-slate-600 flex items-center justify-center shrink-0"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex-1 flex items-center gap-1.5" aria-label="Прогресс урока">
          {steps.map((s, idx) => (
            <div
              key={s.id}
              className={`h-2.5 flex-1 rounded-full transition-colors ${
                idx < stepIdx
                  ? 'bg-emerald-500'
                  : idx === stepIdx
                    ? 'bg-[var(--accent-cobalt)]'
                    : 'bg-stone-300/80'
              }`}
            />
          ))}
        </div>

        {isReplay ? (
          <div className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-100 text-emerald-800 text-[11px] font-bold">
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Повтор</span>
          </div>
        ) : (
          <div className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-100 text-rose-700 text-xs font-extrabold">
            <Heart className="w-4 h-4 fill-rose-500 text-rose-600" />
            <span data-testid="lesson-hearts">{profile.hearts}</span>
          </div>
        )}
      </header>

      <main className="flex-1 px-4 py-3 overflow-y-auto space-y-4">
        {currentStep?.type === 'theory' && <TheoryCard step={currentStep} />}

        {currentStep?.type === 'quiz' && (
          <QuizStepCard
            step={currentStep as QuizStep}
            selectedOptionId={selectedOptionId}
            onSelect={setSelectedOptionId}
            locked={Boolean(feedback?.passed)}
          />
        )}

        {currentStep?.type === 'tap_to_fill' && (
          <ParsonsStepCard
            step={currentStep as TapToFillStep}
            slotTokenIds={tapTokenIds}
            onChangeSlotTokens={setTapTokenIds}
            locked={Boolean(feedback?.passed)}
          />
        )}

        {currentStep?.type === 'bug_fix' && (
          <div className="space-y-3" data-testid="bug-fix-step">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-100 text-amber-900 text-xs font-bold">
                <Bug className="w-3.5 h-3.5 text-amber-700" />
                <span>Шаг 4 · Найди и исправь баг</span>
              </span>
              {currentStep.hint && (
                <button
                  type="button"
                  onClick={() => setShowHint((h) => !h)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-blue-700 px-2 py-1"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  <span>{showHint ? 'Скрыть подсказку' : 'Подсказка'}</span>
                </button>
              )}
            </div>

            <h2 className="text-lg font-bold text-slate-900 leading-snug">
              {currentStep.prompt}
            </h2>

            <div className="rounded-xl bg-amber-50 border border-amber-300 px-3 py-2 text-xs text-amber-950 font-medium">
              {currentStep.bugDescription}
            </div>

            {showHint && currentStep.hint && (
              <div className="rounded-xl bg-blue-50 border border-blue-200 px-3 py-2 text-xs text-blue-900 font-medium">
                {currentStep.hint}
              </div>
            )}

            <CodeSlotEditor
              stepId={currentStep.id}
              languageId={lesson.languageId}
              template={currentStep.template}
              slots={currentStep.slots}
              variant="bug_fix"
              onChange={(values) => setCodeSlotValues(values)}
              disabled={Boolean(feedback?.passed)}
            />
          </div>
        )}

        {currentStep?.type === 'code_slot' && (
          <div className="space-y-3" data-testid="code-fill-step">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-100 text-sky-900 text-xs font-bold">
                <Play className="w-3.5 h-3.5 fill-sky-700" />
                <span>Шаг 5 · Напиши код ({lesson.languageId.toUpperCase()})</span>
              </span>
              {currentStep.hint && (
                <button
                  type="button"
                  onClick={() => setShowHint((h) => !h)}
                  className="inline-flex items-center gap-1 text-xs font-bold text-blue-700 px-2 py-1"
                >
                  <HelpCircle className="w-3.5 h-3.5" />
                  <span>{showHint ? 'Скрыть подсказку' : 'Подсказка'}</span>
                </button>
              )}
            </div>

            <h2 className="text-lg font-bold text-slate-900 leading-snug">
              {currentStep.prompt}
            </h2>

            {showHint && currentStep.hint && (
              <div className="rounded-xl bg-blue-50 border border-blue-200 px-3 py-2 text-xs text-blue-900 font-medium">
                {currentStep.hint}
              </div>
            )}

            <CodeSlotEditor
              stepId={currentStep.id}
              languageId={lesson.languageId}
              template={currentStep.template}
              slots={currentStep.slots}
              variant="code_slot"
              onChange={(values) => setCodeSlotValues(values)}
              disabled={Boolean(feedback?.passed)}
            />
          </div>
        )}
      </main>

      <footer className="p-4 pt-2 bg-[var(--bg-canvas)] border-t border-[var(--border-stone)]">
        {feedback ? (
          <ExecutionFeedbackSheet
            passed={feedback.passed}
            message={feedback.message}
            heartsLost={feedback.heartsLost}
            executionResult={feedback.executionResult}
            currentHearts={profile.hearts}
            isReplay={isReplay}
            isLastStep={isLastStep}
            onContinue={handleAdvance}
            onDismissError={() => setFeedback(null)}
            onOutOfHearts={onOpenOutOfHearts}
          />
        ) : currentStep?.type === 'theory' ? (
          <button
            type="button"
            disabled={submitting}
            onClick={async () => {
              setSubmitting(true);
              try {
                const res = await checkLessonStep(token, lesson.id, {
                  sessionId,
                  stepId: currentStep.id,
                });
                onUpdateProfile(res.profile);
                await handleAdvance();
              } finally {
                setSubmitting(false);
              }
            }}
            data-testid="theory-next-btn"
            className="tactile-btn w-full min-h-[54px] rounded-2xl bg-[var(--accent-cobalt)] border-b-4 border-[var(--accent-cobalt-deep)] text-white font-bold text-base flex items-center justify-center gap-2"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>{isLastStep ? 'Завершить урок' : 'Понятно, далее'}</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={isActionDisabled}
            onClick={handleCheckStep}
            data-testid="check-step-btn"
            className="tactile-btn w-full min-h-[54px] rounded-2xl bg-[var(--accent-emerald)] border-b-4 border-[var(--accent-emerald-deep)] text-white font-bold text-base flex items-center justify-center gap-2 disabled:bg-stone-300 disabled:border-stone-400 disabled:text-stone-500"
          >
            {submitting ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Выполняем проверку...</span>
              </>
            ) : (
              <span>Проверить</span>
            )}
          </button>
        )}
      </footer>
    </div>
  );
};
