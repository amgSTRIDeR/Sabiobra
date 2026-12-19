/**
 * Dragging an item of a list to a new place. A gap is a place between items: 0 before the first,
 * the length after the last.
 */

/** The gap to mark while `from` is dragged over `gap`; null when a drop there would change nothing. */
export function dropMark(from: number, gap: number | null): number | null {
  if (from < 0 || gap === null || gap === from || gap === from + 1) return null;
  return gap;
}

/** The index the dragged item takes among the others when dropped at the marked gap. */
export function dropPlace(from: number, mark: number): number {
  return mark > from ? mark - 1 : mark;
}
