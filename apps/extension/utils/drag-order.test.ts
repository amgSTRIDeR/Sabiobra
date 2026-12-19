import { describe, expect, it } from 'vitest';
import { dropMark, dropPlace } from './drag-order';

/** The list as it would look with the item at `from` put into the gap `gap` of the original list. */
function inserted(list: number[], from: number, gap: number): number[] {
  const item = list[from]!;
  const before = list.slice(0, gap).filter((_, i) => i !== from);
  const after = list.slice(gap).filter((_, i) => i + gap !== from);
  return [...before, item, ...after];
}

function moved(list: number[], from: number, place: number): number[] {
  const others = list.filter((_, i) => i !== from);
  return [...others.slice(0, place), list[from]!, ...others.slice(place)];
}

describe('dropMark', () => {
  it('shows no mark at the gaps on either side of the dragged item', () => {
    expect(dropMark(2, 2)).toBeNull();
    expect(dropMark(2, 3)).toBeNull();
    expect(dropMark(2, 0)).toBe(0);
    expect(dropMark(2, 4)).toBe(4);
  });

  it('shows no mark while nothing is dragged or no gap is known', () => {
    expect(dropMark(-1, 1)).toBeNull();
    expect(dropMark(1, null)).toBeNull();
  });
});

describe('dropPlace', () => {
  // Exhaustive for short lists: the item lands where the mark was drawn, and the others keep their order.
  it('puts the item into the marked gap for every list, item and gap', () => {
    for (let length = 1; length <= 6; length += 1) {
      const list = Array.from({ length }, (_, i) => i);
      for (let from = 0; from < length; from += 1) {
        for (let gap = 0; gap <= length; gap += 1) {
          const mark = dropMark(from, gap);
          const result = mark === null ? list : moved(list, from, dropPlace(from, mark));
          expect(result).toEqual(inserted(list, from, gap));
        }
      }
    }
  });
});
