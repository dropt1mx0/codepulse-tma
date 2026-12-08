import {
  Annotation,
  EditorState,
  RangeSetBuilder,
  StateEffect,
  StateField,
  type Extension,
} from '@codemirror/state';
import { Decoration, EditorView, WidgetType, type DecorationSet } from '@codemirror/view';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags as t } from '@lezer/highlight';
import {
  areChangesWithinSlots,
  getEditableLineNumbers,
  mapSlotRanges,
  type SlotRange,
  type TextChangeTuple,
} from './scaffoldUtils';

export const bypassScaffoldFilterAnnotation = Annotation.define<boolean>();
export const resetSlotsEffect = StateEffect.define<SlotRange[]>();
export const setActiveSlotEffect = StateEffect.define<string | null>();

export const slotsStateField: StateField<SlotRange[]> = StateField.define<SlotRange[]>({
  create: (): SlotRange[] => [],
  update(slots: SlotRange[], tr): SlotRange[] {
    for (const effect of tr.effects) {
      if (effect.is(resetSlotsEffect)) {
        return effect.value;
      }
    }
    if (!tr.docChanged) {
      return slots;
    }
    const changes: TextChangeTuple[] = [];
    tr.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
      changes.push({
        fromA,
        toA,
        insertedText: inserted.toString(),
      });
    });
    const activeSlot: string | null =
      tr.startState.field(activeSlotStateField, false) ?? null;
    return mapSlotRanges(slots, changes, activeSlot);
  },
});

export const activeSlotStateField: StateField<string | null> = StateField.define<
  string | null
>({
  create: (): string | null => null,
  update(current: string | null, tr): string | null {
    for (const effect of tr.effects) {
      if (effect.is(setActiveSlotEffect)) {
        return effect.value;
      }
      if (effect.is(resetSlotsEffect)) {
        return effect.value[0]?.id ?? null;
      }
    }
    if (tr.selection || tr.docChanged) {
      const slots: SlotRange[] = tr.state.field(slotsStateField, false) ?? [];
      const head = tr.state.selection.main.head;
      const found = slots.find((s) => head >= s.from && head <= s.to);
      if (found) {
        return found.id;
      }
    }
    return current;
  },
});

class EmptySlotWidget extends WidgetType {
  constructor(
    readonly slotId: string,
    readonly placeholder: string,
    readonly isActive: boolean,
  ) {
    super();
  }

  eq(other: EmptySlotWidget): boolean {
    return (
      other.slotId === this.slotId &&
      other.placeholder === this.placeholder &&
      other.isActive === this.isActive
    );
  }

  toDOM(view: EditorView): HTMLElement {
    const span = document.createElement('button');
    span.type = 'button';
    span.className = this.isActive
      ? 'cm-empty-slot-pill cm-empty-slot-active'
      : 'cm-empty-slot-pill';
    span.textContent = this.placeholder;
    span.setAttribute('data-slot-id', this.slotId);
    span.setAttribute('aria-label', `Заполнить пропуск ${this.slotId}`);
    span.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const slots = view.state.field(slotsStateField, false) ?? [];
      const target = slots.find((s) => s.id === this.slotId);
      if (target) {
        view.focus();
        view.dispatch({
          selection: { anchor: target.from },
          effects: setActiveSlotEffect.of(target.id),
        });
      }
    });
    return span;
  }

  ignoreEvent(): boolean {
    return false;
  }
}

export const scaffoldTransactionFilter = EditorState.transactionFilter.of((tr) => {
  if (tr.annotation(bypassScaffoldFilterAnnotation)) {
    return tr;
  }
  if (!tr.docChanged) {
    return tr;
  }
  const slots = tr.startState.field(slotsStateField, false) ?? [];
  const activeSlot = tr.startState.field(activeSlotStateField, false) ?? null;

  const changes: TextChangeTuple[] = [];
  tr.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
    changes.push({
      fromA,
      toA,
      insertedText: inserted.toString(),
    });
  });

  if (!areChangesWithinSlots(slots, changes, activeSlot)) {
    return [];
  }

  return tr;
});

const lockedLineDecorations = EditorView.decorations.compute(
  [slotsStateField, 'doc'],
  (state): DecorationSet => {
    const slots: SlotRange[] = state.field(slotsStateField, false) ?? [];
    const docText = state.doc.toString();
    const builder = new RangeSetBuilder<Decoration>();
    const editableLines = getEditableLineNumbers(docText, slots);

    for (let lineNo = 1; lineNo <= state.doc.lines; lineNo++) {
      if (!editableLines.has(lineNo)) {
        const line = state.doc.line(lineNo);
        builder.add(
          line.from,
          line.from,
          Decoration.line({ attributes: { class: 'cm-locked-line' } }),
        );
      }
    }

    return builder.finish();
  },
);

const slotInlineDecorations = EditorView.decorations.compute(
  [slotsStateField, activeSlotStateField, 'doc'],
  (state): DecorationSet => {
    const slots: SlotRange[] = state.field(slotsStateField, false) ?? [];
    const activeId = state.field(activeSlotStateField, false);
    const docLen = state.doc.length;

    const builder = new RangeSetBuilder<Decoration>();
    let cursor = 0;
    const sorted = [...slots].sort((a, b) => a.from - b.from);

    for (const slot of sorted) {
      if (cursor < slot.from) {
        builder.add(
          cursor,
          slot.from,
          Decoration.mark({ class: 'cm-locked-span' }),
        );
      }

      const isActive = slot.id === activeId;
      if (slot.from < slot.to) {
        builder.add(
          slot.from,
          slot.to,
          Decoration.mark({
            class: isActive ? 'cm-slot-mark cm-slot-active' : 'cm-slot-mark',
            attributes: { 'data-slot-id': slot.id },
          }),
        );
      } else {
        builder.add(
          slot.from,
          slot.from,
          Decoration.widget({
            widget: new EmptySlotWidget(slot.id, slot.placeholder, isActive),
            side: 1,
          }),
        );
      }
      cursor = slot.to;
    }

    if (cursor < docLen) {
      builder.add(cursor, docLen, Decoration.mark({ class: 'cm-locked-span' }));
    }

    return builder.finish();
  },
);

export const obsidianHighlightStyle = HighlightStyle.define([
  { tag: [t.keyword, t.controlKeyword, t.operatorKeyword], color: '#7DD3FC', fontWeight: '600' },
  { tag: [t.function(t.variableName), t.definition(t.function(t.variableName))], color: '#C4B5FD' },
  { tag: [t.variableName, t.propertyName], color: '#F1F5F9' },
  { tag: [t.string, t.special(t.string)], color: '#6EE7B7' },
  { tag: [t.number, t.bool, t.null], color: '#FCD34D' },
  { tag: [t.operator, t.punctuation], color: '#94A3B8' },
  { tag: t.comment, color: '#64748B', fontStyle: 'italic' },
  { tag: [t.typeName, t.className], color: '#FDA4AF' },
]);

export const obsidianScaffoldTheme = EditorView.theme(
  {
    '&': {
      backgroundColor: '#121620',
      color: '#F1F5F9',
      fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
      fontSize: '14px',
      lineHeight: '1.65',
      borderRadius: '16px',
    },
    '.cm-scroller': {
      overflow: 'auto',
      padding: '12px 0',
      fontFamily: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
    },
    '.cm-content': {
      padding: '0 14px 0 4px',
      caretColor: '#38BDF8',
    },
    '.cm-gutters': {
      backgroundColor: '#121620',
      color: '#475569',
      borderRight: '1px solid rgba(148, 163, 184, 0.12)',
      paddingLeft: '6px',
      paddingRight: '8px',
      userSelect: 'none',
    },
    '.cm-activeLineGutter': {
      backgroundColor: 'rgba(56, 189, 248, 0.08)',
      color: '#94A3B8',
    },
    '.cm-activeLine': {
      backgroundColor: 'rgba(56, 189, 248, 0.05)',
    },
    '.cm-locked-line': {
      backgroundColor: 'rgba(15, 23, 42, 0.45)',
    },
    '.cm-locked-span': {
      opacity: '0.78',
    },
    '.cm-slot-mark': {
      backgroundColor: 'rgba(37, 99, 235, 0.24)',
      borderBottom: '2px solid #60A5FA',
      borderRadius: '4px',
      padding: '1px 3px',
      color: '#FFFFFF',
    },
    '.cm-slot-active': {
      backgroundColor: 'rgba(56, 189, 248, 0.28)',
      borderBottom: '2px solid #38BDF8',
      boxShadow: '0 0 0 1px rgba(56, 189, 248, 0.45)',
    },
    '.cm-empty-slot-pill': {
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      minWidth: '58px',
      padding: '0 8px',
      margin: '0 2px',
      height: '24px',
      borderRadius: '6px',
      border: '1.5px dashed rgba(96, 165, 250, 0.7)',
      backgroundColor: 'rgba(37, 99, 235, 0.16)',
      color: '#93C5FD',
      fontSize: '12px',
      fontFamily: '"JetBrains Mono", monospace',
      cursor: 'pointer',
      verticalAlign: 'middle',
    },
    '.cm-empty-slot-active': {
      borderColor: '#38BDF8',
      backgroundColor: 'rgba(56, 189, 248, 0.25)',
      color: '#E0F2FE',
      boxShadow: '0 0 0 2px rgba(56, 189, 248, 0.25)',
    },
    '&.cm-focused': {
      outline: 'none',
    },
    '.cm-selectionBackground, ::selection': {
      backgroundColor: 'rgba(56, 189, 248, 0.3) !important',
    },
  },
  { dark: true },
);

export function createScaffoldExtensions(initialSlots: SlotRange[]): Extension[] {
  return [
    slotsStateField.init(() => initialSlots),
    activeSlotStateField.init(() => initialSlots[0]?.id ?? null),
    scaffoldTransactionFilter,
    lockedLineDecorations,
    slotInlineDecorations,
    obsidianScaffoldTheme,
    syntaxHighlighting(obsidianHighlightStyle),
    EditorView.contentAttributes.of({
      autocapitalize: 'off',
      autocorrect: 'off',
      autocomplete: 'off',
      spellcheck: 'false',
    }),
  ];
}
