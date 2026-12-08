import React, { useEffect, useMemo, useRef, useState } from 'react';
import { EditorState } from '@codemirror/state';
import { EditorView, keymap, lineNumbers } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { python } from '@codemirror/lang-python';
import { javascript } from '@codemirror/lang-javascript';
import { cpp } from '@codemirror/lang-cpp';
import { rust } from '@codemirror/lang-rust';
import { Lock, RotateCcw } from 'lucide-react';
import type { LanguageId, SlotDefinition } from '../../types/lesson';
import {
  activeSlotStateField,
  bypassScaffoldFilterAnnotation,
  createScaffoldExtensions,
  resetSlotsEffect,
  setActiveSlotEffect,
  slotsStateField,
} from './scaffoldExtension';
import {
  extractSlotValuesFromDoc,
  parseTemplateToSlots,
  type SlotRange,
} from './scaffoldUtils';
import { MobileAccessoryBar } from './MobileAccessoryBar';

interface CodeSlotEditorProps {
  stepId: string;
  languageId: LanguageId;
  template: string;
  slots: SlotDefinition[];
  initialValues?: Record<string, string>;
  onChange: (slotValues: Record<string, string>, fullCode: string) => void;
  disabled?: boolean;
  variant?: 'code_slot' | 'bug_fix';
}

function getLanguageExtension(languageId: LanguageId) {
  switch (languageId) {
    case 'python':
      return python();
    case 'javascript':
      return javascript();
    case 'cpp':
      return cpp();
    case 'rust':
      return rust();
  }
}

export const CodeSlotEditor: React.FC<CodeSlotEditorProps> = ({
  stepId,
  languageId,
  template,
  slots,
  initialValues,
  onChange,
  disabled = false,
  variant = 'code_slot',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const parsedInitial = useMemo(
    () => parseTemplateToSlots(template, slots, initialValues),
    [stepId, template, slots],
  );

  const [slotSnapshot, setSlotSnapshot] = useState<SlotRange[]>(parsedInitial.slots);
  const [activeSlotId, setActiveSlotId] = useState<string | null>(
    parsedInitial.slots[0]?.id ?? null,
  );

  useEffect(() => {
    if (!containerRef.current) return;

    const updateListener = EditorView.updateListener.of((update) => {
      const currentSlots = update.state.field(slotsStateField, false) ?? [];
      const activeId = update.state.field(activeSlotStateField, false) ?? null;

      if (update.docChanged || update.selectionSet) {
        setSlotSnapshot(currentSlots);
        setActiveSlotId(activeId);
      }

      if (update.docChanged) {
        const docText = update.state.doc.toString();
        const values = extractSlotValuesFromDoc(docText, currentSlots);
        onChangeRef.current(values, docText);
      }
    });

    const firstSlot = parsedInitial.slots[0];
    const startState = EditorState.create({
      doc: parsedInitial.docText,
      selection: firstSlot ? { anchor: firstSlot.to } : undefined,
      extensions: [
        lineNumbers(),
        history(),
        keymap.of([...defaultKeymap, ...historyKeymap]),
        getLanguageExtension(languageId),
        EditorView.editable.of(!disabled),
        ...createScaffoldExtensions(parsedInitial.slots),
        updateListener,
      ],
    });

    const view = new EditorView({
      state: startState,
      parent: containerRef.current,
    });
    viewRef.current = view;

    const initValues = extractSlotValuesFromDoc(
      parsedInitial.docText,
      parsedInitial.slots,
    );
    onChangeRef.current(initValues, parsedInitial.docText);
    setSlotSnapshot(parsedInitial.slots);
    setActiveSlotId(firstSlot?.id ?? null);

    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, [stepId, languageId, parsedInitial, disabled]);

  const activeSlotIndex = useMemo(
    () => slotSnapshot.findIndex((s) => s.id === activeSlotId),
    [slotSnapshot, activeSlotId],
  );

  const handleInsertSymbol = (token: string, cursorOffset?: number) => {
    const view = viewRef.current;
    if (!view || disabled) return;

    const currentSlots = view.state.field(slotsStateField, false) ?? [];
    if (currentSlots.length === 0) return;

    const sel = view.state.selection.main;
    let targetSlot = currentSlots.find(
      (s) => sel.from >= s.from && sel.to <= s.to,
    );

    let insertFrom = sel.from;
    let insertTo = sel.to;

    if (!targetSlot) {
      const activeId = view.state.field(activeSlotStateField, false);
      targetSlot =
        currentSlots.find((s) => s.id === activeId) ?? currentSlots[0];
      insertFrom = targetSlot.to;
      insertTo = targetSlot.to;
    }

    const nextCaret =
      cursorOffset !== undefined
        ? insertFrom + cursorOffset
        : insertFrom + token.length;

    view.focus();
    view.dispatch({
      changes: { from: insertFrom, to: insertTo, insert: token },
      selection: { anchor: nextCaret },
      effects: setActiveSlotEffect.of(targetSlot.id),
    });
  };

  const handleNextSlot = () => {
    const view = viewRef.current;
    if (!view || disabled) return;
    const currentSlots = view.state.field(slotsStateField, false) ?? [];
    if (currentSlots.length === 0) return;

    const currentId = view.state.field(activeSlotStateField, false);
    const idx = currentSlots.findIndex((s) => s.id === currentId);
    const nextSlot = currentSlots[(idx + 1) % currentSlots.length];

    view.focus();
    view.dispatch({
      selection: { anchor: nextSlot.from, head: nextSlot.to },
      effects: setActiveSlotEffect.of(nextSlot.id),
      scrollIntoView: true,
    });
  };

  const handleReset = () => {
    const view = viewRef.current;
    if (!view || disabled) return;
    const fresh = parseTemplateToSlots(template, slots);

    view.dispatch({
      changes: {
        from: 0,
        to: view.state.doc.length,
        insert: fresh.docText,
      },
      selection: fresh.slots[0] ? { anchor: fresh.slots[0].to } : undefined,
      effects: resetSlotsEffect.of(fresh.slots),
      annotations: bypassScaffoldFilterAnnotation.of(true),
    });
    view.focus();
  };

  return (
    <div className="space-y-2.5" data-testid="code-scaffold-editor">
      <div
        className={`rounded-2xl overflow-hidden bg-[#121620] border shadow-xl ${
          variant === 'bug_fix' ? 'border-amber-500/60' : 'border-slate-800'
        }`}
      >
        <div className="flex items-center justify-between px-3.5 py-2 bg-[#1A202E] border-b border-slate-800/90">
          <div className="flex items-center gap-2 text-xs text-slate-300 font-medium">
            <Lock className="w-3.5 h-3.5 text-sky-400" />
            <span>
              {variant === 'bug_fix'
                ? 'Каркас программы · исправь выделенный слот'
                : 'Каркас программы · редактируй только слоты'}
            </span>
          </div>
          <button
            type="button"
            onClick={handleReset}
            disabled={disabled}
            data-testid="reset-scaffold-btn"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs text-slate-300 hover:text-white hover:bg-slate-700/60 transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Сброс</span>
          </button>
        </div>

        <div ref={containerRef} className="min-h-[140px]" />

        <div className="flex items-center gap-2 px-3.5 py-2 bg-[#0E121A] border-t border-slate-800/80 overflow-x-auto no-scrollbar">
          {slotSnapshot.map((slot, idx) => {
            const isActive = slot.id === activeSlotId;
            const filled = slot.to > slot.from;
            return (
              <button
                key={slot.id}
                type="button"
                data-testid={`slot-pill-${slot.id}`}
                onClick={() => {
                  const view = viewRef.current;
                  if (!view) return;
                  view.focus();
                  view.dispatch({
                    selection: { anchor: slot.from, head: slot.to },
                    effects: setActiveSlotEffect.of(slot.id),
                  });
                }}
                className={`shrink-0 px-2.5 py-1 rounded-lg text-[11px] font-mono border transition ${
                  isActive
                    ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                    : filled
                      ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-300'
                      : 'bg-slate-800/70 border-slate-700 text-slate-400'
                }`}
              >
                #{idx + 1}: {filled ? 'заполнен' : slot.placeholder}
              </button>
            );
          })}
        </div>
      </div>

      {!disabled && (
        <MobileAccessoryBar
          onInsert={handleInsertSymbol}
          onNextSlot={handleNextSlot}
          slotCount={slotSnapshot.length}
          activeSlotIndex={activeSlotIndex}
        />
      )}
    </div>
  );
};

// Re-export alias for backwards compatibility
export const CodeScaffoldEditor = CodeSlotEditor;
