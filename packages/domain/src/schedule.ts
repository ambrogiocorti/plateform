/**
 * Events have days and shifts (e.g. "sabato sera", "domenica pranzo").
 * A category or product can be restricted to some shifts; an empty list means
 * it is always visible.
 */
export interface ShiftVisibility {
  readonly shiftIds: readonly string[];
}

export function isVisibleInShift(visibility: ShiftVisibility | undefined, shiftId: string): boolean {
  if (!visibility || visibility.shiftIds.length === 0) return true;
  return visibility.shiftIds.includes(shiftId);
}
