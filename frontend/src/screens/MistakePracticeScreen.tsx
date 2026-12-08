import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Dumbbell, Heart, Loader2, X, XCircle } from 'lucide-react';
import type {
  BugFixStep,
  CodeSlotStep,
  QuizStep,
  TapToFillStep,
  UserProfile,
} from '../types/lesson';
import {
  checkPracticeItem,
  completeMistakePractice,
  fetchMistakePractice,
  type PracticeTask,
} from '../services/api';
import { executeCodeStep } from '../execution/executionEngine';
import { assembleCodeFromSlots } from '../components/editor/scaffoldUtils';
import { QuizStepCard } from '../components/lesson/QuizStepCard';
import { ParsonsStepCard } from '../components/lesson/ParsonsStepCard';
import { CodeSlotEditor } from '../components/editor/CodeScaffoldEditor';
import { syncTelegramBackButton } from '../services/telegram';

interface MistakePracticeScreenProps {
  token: string;
  onRecovered: (profile: UserProfile) => void;
  onCancel: () => void;
}

export const MistakePracticeScreen: React.FC<MistakePracticeScreenProps> = ({
  token,
  onRecovered,
  onCancel,
}) => {
  const [loading, setLoading] = useState(true);
  const [practiceToken, setPracticeToken] = useState<string>('');
  const [tasks, setTasks] = useState<PracticeTask[]>([]);
  const [idx, setIdx] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ passed: boolean; message: string } | null>(null);
  const [resolved, setResolved] = useState<Array<{ lessonId: string; stepId: string }>>([]);

  const [selectedOptionId, setSelectedOptionId] = useState<string | null>(null);
  const [tapTokenIds, setTapTokenIds] = useState<Record<string, string | null>>({});
  const [codeSlotValues, setCodeSlotValues] = useState<Record<string, string>>({});

  useEffect(() => {
    return syncTelegramBackButton(true, onCancel);
  }, [onCancel]);

  useEffect(() => {
    let alive = true;
    fetchMistakePractice(token)
      .then((res) => {
        if (!alive) return;
        setPracticeToken(res.practiceToken);
        setTasks(res.tasks);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [token]);

  const currentTask = tasks[idx];
  const currentStep = currentTask?.step;

  useEffect(() => {
    setSelectedOptionId(null);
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
  }, [idx, currentStep?.id]);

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

  const handleCheck = async () => {
    if (!currentTask || !currentStep) return;
    setSubmitting(true);
    try {
      let clientResult;
      if (currentStep.type === 'bug_fix' || currentStep.type === 'code_slot') {
        const codeStep = currentStep as BugFixStep | CodeSlotStep;
        const assembled = assembleCodeFromSlots(codeStep.template, codeSlotValues);
        clientResult = await executeCodeStep({
          languageId: currentTask.languageId,
          lessonId: currentTask.lessonId,
          stepIndex: 0,
          stepId: codeStep.id,
          userCode: assembled,
          slotValues: codeSlotValues,
          tests: codeStep.tests,
          constraints: codeStep.constraints,
          authToken: token,
        });
      }

      const res = await checkPracticeItem(token, {
        lessonId: currentTask.lessonId,
        stepId: currentStep.id,
        selectedOptionId: selectedOptionId ?? undefined,
        slotValues:
          currentStep.type === 'tap_to_fill'
            ? tapSlotValues
            : currentStep.type === 'bug_fix' || currentStep.type === 'code_slot'
              ? codeSlotValues
              : undefined,
        clientResult,
      });

      setFeedback(res);
      if (res.passed) {
        setResolved((prev) => [
          ...prev,
          { lessonId: currentTask.lessonId, stepId: currentStep.id },
        ]);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleNextOrFinish = async () => {
    if (idx < tasks.length - 1) {
      setIdx((p) => p + 1);
      return;
    }
    setSubmitting(true);
    try {
      const done = await completeMistakePractice(token, practiceToken, resolved);
      onRecovered(done.profile);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[100dvh] bg-[var(--bg-canvas)] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-emerald-600" />
      </div>
    );
  }

  return (
    <div
      className="min-h-[100dvh] bg-[var(--bg-canvas)] flex flex-col justify-between"
      data-testid="mistake-practice-screen"
    >
      <header className="px-4 pt-3 pb-2 flex items-center gap-3 border-b border-[var(--border-stone)]">
        <button
          type="button"
          onClick={onCancel}
          className="w-10 h-10 rounded-xl bg-white border border-[var(--border-stone)] flex items-center justify-center"
        >
          <X className="w-5 h-5 text-slate-600" />
        </button>
        <div className="flex-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-700">
            <Dumbbell className="w-4 h-4" />
            <span>Работа над ошибками ({idx + 1}/{tasks.length})</span>
          </div>
          <div className="text-[11px] text-slate-500">{currentTask?.lessonTitle}</div>
        </div>
        <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-emerald-100 text-emerald-800 text-xs font-extrabold">
          +1 <Heart className="w-3.5 h-3.5 fill-emerald-600" />
        </div>
      </header>

      <main className="flex-1 px-4 py-4 overflow-y-auto">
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
        {(currentStep?.type === 'bug_fix' || currentStep?.type === 'code_slot') && (
          <div className="space-y-3">
            <h2 className="text-lg font-bold text-slate-900">{currentStep.prompt}</h2>
            <CodeSlotEditor
              stepId={currentStep.id}
              languageId={currentTask.languageId}
              template={currentStep.template}
              slots={currentStep.slots}
              variant={currentStep.type}
              onChange={(vals) => setCodeSlotValues(vals)}
              disabled={Boolean(feedback?.passed)}
            />
          </div>
        )}
      </main>

      <footer className="p-4 border-t border-[var(--border-stone)]">
        {feedback ? (
          <div
            className={`rounded-2xl p-4 border-2 space-y-3 ${
              feedback.passed
                ? 'bg-emerald-50 border-emerald-400'
                : 'bg-rose-50 border-rose-400'
            }`}
          >
            <div className="flex items-center gap-2 font-bold text-sm">
              {feedback.passed ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              ) : (
                <XCircle className="w-5 h-5 text-rose-600" />
              )}
              <span>{feedback.message}</span>
            </div>
            {feedback.passed ? (
              <button
                type="button"
                disabled={submitting}
                onClick={handleNextOrFinish}
                data-testid="practice-continue-btn"
                className="tactile-btn w-full min-h-[48px] rounded-2xl bg-[var(--accent-emerald)] border-b-4 border-[var(--accent-emerald-deep)] text-white font-bold text-sm"
              >
                {idx < tasks.length - 1 ? 'Следующее задание' : 'Забрать +1 жизнь'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="tactile-btn w-full min-h-[48px] rounded-2xl bg-[var(--accent-crimson)] border-b-4 border-[var(--accent-crimson-deep)] text-white font-bold text-sm"
              >
                Попробовать снова
              </button>
            )}
          </div>
        ) : (
          <button
            type="button"
            disabled={submitting}
            onClick={handleCheck}
            data-testid="practice-check-btn"
            className="tactile-btn w-full min-h-[52px] rounded-2xl bg-[var(--accent-emerald)] border-b-4 border-[var(--accent-emerald-deep)] text-white font-bold text-base"
          >
            {submitting ? 'Проверяем...' : 'Проверить'}
          </button>
        )}
      </footer>
    </div>
  );
};
