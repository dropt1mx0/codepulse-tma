import { describe, expect, it } from 'vitest';
import { EditorState } from '@codemirror/state';
import {
  assembleCodeFromSlots,
  areChangesWithinSlots,
  extractSlotValuesFromDoc,
  mapSlotRanges,
  parseTemplateToSlots,
} from './scaffoldUtils';
import { createScaffoldExtensions, slotsStateField } from './scaffoldExtension';

describe('scaffoldUtils & CodeMirror transactionFilter', () => {
  const template = 'def add(a, b):\n    res = {{slot_1}}\n    return {{slot_2}}';
  const slotDefs = [
    { id: 'slot_1', placeholder: 'a + b', initialValue: '' },
    { id: 'slot_2', placeholder: 'res', initialValue: '' },
  ];

  it('parses template markers into exact character slot intervals', () => {
    const parsed = parseTemplateToSlots(template, slotDefs);
    expect(parsed.docText).toBe('def add(a, b):\n    res = \n    return ');
    expect(parsed.slots).toHaveLength(2);
    expect(parsed.slots[0]).toMatchObject({ id: 'slot_1', from: 25, to: 25 });
    expect(parsed.slots[1]).toMatchObject({ id: 'slot_2', from: 37, to: 37 });
  });

  it('assembles slot values back into executable code', () => {
    const assembled = assembleCodeFromSlots(template, {
      slot_1: 'a + b',
      slot_2: 'res',
    });
    expect(assembled).toBe('def add(a, b):\n    res = a + b\n    return res');
  });

  it('rejects edits touching locked template lines and accepts edits inside slots', () => {
    const parsed = parseTemplateToSlots(template, slotDefs);
    expect(
      areChangesWithinSlots(parsed.slots, [{ fromA: 0, toA: 3, insertedText: 'fun' }]),
    ).toBe(false);
    // Backspace just before slot_1
    expect(
      areChangesWithinSlots(parsed.slots, [{ fromA: 24, toA: 25, insertedText: '' }]),
    ).toBe(false);
    // Valid insertion inside empty slot_1
    expect(
      areChangesWithinSlots(parsed.slots, [{ fromA: 25, toA: 25, insertedText: 'a + b' }]),
    ).toBe(true);
    // Newline rejected for single-line slot
    expect(
      areChangesWithinSlots(parsed.slots, [{ fromA: 25, toA: 25, insertedText: 'a\nb' }]),
    ).toBe(false);
  });

  it('maps slot ranges accurately as text grows and shrinks', () => {
    const parsed = parseTemplateToSlots(template, slotDefs);
    const updated = mapSlotRanges(parsed.slots, [
      { fromA: 25, toA: 25, insertedText: 'a + b' },
    ]);
    expect(updated[0]).toMatchObject({ from: 25, to: 30 });
    expect(updated[1]).toMatchObject({ from: 42, to: 42 });

    const updated2 = mapSlotRanges(updated, [
      { fromA: 42, toA: 42, insertedText: 'res' },
    ]);
    expect(updated2[0]).toMatchObject({ from: 25, to: 30 });
    expect(updated2[1]).toMatchObject({ from: 42, to: 45 });
  });

  it('enforces read-only scaffold inside CodeMirror EditorState.transactionFilter', () => {
    const parsed = parseTemplateToSlots(template, slotDefs);
    let state = EditorState.create({
      doc: parsed.docText,
      extensions: createScaffoldExtensions(parsed.slots),
    });

    // Attempt to delete "def" on locked line 1 -> rejected
    const blocked = state.update({ changes: { from: 0, to: 3, insert: '' } });
    expect(blocked.state.doc.toString()).toBe(parsed.docText);

    // Attempt to backspace before slot_1 -> rejected
    const blockedBackspace = state.update({ changes: { from: 24, to: 25, insert: '' } });
    expect(blockedBackspace.state.doc.toString()).toBe(parsed.docText);

    // Insert inside slot_1 -> allowed
    state = state.update({ changes: { from: 25, to: 25, insert: 'a + b' } }).state;
    const slotsAfterFirst = state.field(slotsStateField);
    expect(slotsAfterFirst[0]).toMatchObject({ from: 25, to: 30 });
    expect(slotsAfterFirst[1]).toMatchObject({ from: 42, to: 42 });

    // Insert inside slot_2 -> allowed
    state = state.update({ changes: { from: 42, to: 42, insert: 'res' } }).state;
    const values = extractSlotValuesFromDoc(
      state.doc.toString(),
      state.field(slotsStateField),
    );
    expect(values).toEqual({ slot_1: 'a + b', slot_2: 'res' });
  });
});
