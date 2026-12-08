import type { SlotDefinition } from '../../types/lesson';

export interface SlotRange {
  id: string;
  from: number;
  to: number;
  placeholder: string;
  initialValue: string;
  multiline: boolean;
}

export interface ParsedScaffold {
  docText: string;
  slots: SlotRange[];
}

export interface TextChangeTuple {
  fromA: number;
  toA: number;
  insertedText: string;
}

const SLOT_TOKEN_REGEX = /\{\{(slot_[a-zA-Z0-9_]+)\}\}/g;

/**
 * Parses a template containing {{slot_N}} markers into a plain code document
 * plus exact character intervals [from, to] for each editable slot.
 */
export function parseTemplateToSlots(
  template: string,
  slotDefs: SlotDefinition[],
  overrideValues?: Record<string, string>,
): ParsedScaffold {
  const defById = new Map(slotDefs.map((s) => [s.id, s]));
  const slots: SlotRange[] = [];
  let docText = '';
  let lastIndex = 0;

  for (const match of template.matchAll(SLOT_TOKEN_REGEX)) {
    const matchIndex = match.index ?? 0;
    const slotId = match[1];
    const def = defById.get(slotId);
    const initialValue = def?.initialValue ?? '';
    const value = overrideValues?.[slotId] ?? initialValue;

    docText += template.slice(lastIndex, matchIndex);
    const from = docText.length;
    docText += value;
    const to = docText.length;

    slots.push({
      id: slotId,
      from,
      to,
      placeholder: def?.placeholder ?? '...',
      initialValue,
      multiline: Boolean(def?.multiline),
    });

    lastIndex = matchIndex + match[0].length;
  }

  docText += template.slice(lastIndex);
  return { docText, slots };
}

/**
 * Replaces {{slot_N}} markers in a template with user-provided slot strings.
 */
export function assembleCodeFromSlots(
  template: string,
  slotValues: Record<string, string>,
): string {
  return template.replace(SLOT_TOKEN_REGEX, (_full, slotId: string) => {
    return slotValues[slotId] ?? '';
  });
}

/**
 * Reads current slot values from the live editor document using tracked ranges.
 */
export function extractSlotValuesFromDoc(
  docText: string,
  slots: SlotRange[],
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const slot of slots) {
    result[slot.id] = docText.slice(slot.from, slot.to);
  }
  return result;
}

/**
 * Finds the slot containing [fromA, toA]. Returns null if the edit touches
 * any read-only template character or crosses outside a slot boundary.
 */
export function findOwningSlot(
  slots: SlotRange[],
  fromA: number,
  toA: number,
  insertedText: string,
  preferredSlotId?: string | null,
): SlotRange | null {
  const candidates = slots.filter((slot) => {
    if (fromA < slot.from || toA > slot.to) {
      return false;
    }
    if (!slot.multiline && insertedText.includes('\n')) {
      return false;
    }
    return true;
  });

  if (candidates.length === 0) {
    return null;
  }

  if (preferredSlotId) {
    const preferred = candidates.find((c) => c.id === preferredSlotId);
    if (preferred) {
      return preferred;
    }
  }

  return candidates[0];
}

/**
 * Validates that every change in a transaction stays strictly inside editable slots.
 */
export function areChangesWithinSlots(
  slots: SlotRange[],
  changes: TextChangeTuple[],
  preferredSlotId?: string | null,
): boolean {
  for (const ch of changes) {
    if (!findOwningSlot(slots, ch.fromA, ch.toA, ch.insertedText, preferredSlotId)) {
      return false;
    }
  }
  return true;
}

/**
 * Remaps slot [from, to] positions across one or more document changes
 * (expressed in pre-transaction coordinates, sorted ascending by fromA).
 */
export function mapSlotRanges(
  slots: SlotRange[],
  changes: TextChangeTuple[],
  preferredSlotId?: string | null,
): SlotRange[] {
  if (changes.length === 0) {
    return slots;
  }

  return slots.map((slot) => {
    let deltaBefore = 0;
    let deltaInside = 0;

    for (const ch of changes) {
      const changeDelta = ch.insertedText.length - (ch.toA - ch.fromA);
      const owner = findOwningSlot(slots, ch.fromA, ch.toA, ch.insertedText, preferredSlotId);

      if (owner && owner.id === slot.id) {
        deltaInside += changeDelta;
      } else if (ch.toA <= slot.from) {
        deltaBefore += changeDelta;
      }
    }

    return {
      ...slot,
      from: slot.from + deltaBefore,
      to: slot.to + deltaBefore + deltaInside,
    };
  });
}

/**
 * Computes which lines are locked vs editable for subtle visual gutter/line styling.
 */
export function getEditableLineNumbers(docText: string, slots: SlotRange[]): Set<number> {
  const lines = new Set<number>();
  if (slots.length === 0) return lines;

  // Precompute line start offsets (1-indexed)
  const lineStarts: number[] = [0];
  for (let i = 0; i < docText.length; i++) {
    if (docText[i] === '\n') {
      lineStarts.push(i + 1);
    }
  }

  const lineAtOffset = (pos: number): number => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (lineStarts[mid] <= pos) {
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }
    return hi + 1;
  };

  for (const slot of slots) {
    const startLine = lineAtOffset(slot.from);
    const endLine = lineAtOffset(slot.to);
    for (let l = startLine; l <= endLine; l++) {
      lines.add(l);
    }
  }

  return lines;
}
