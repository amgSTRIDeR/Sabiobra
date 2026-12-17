import { describe, expect, it, vi } from 'vitest';
import { readSelectionOrPage, type ReadScope } from './read-scope';

const read = (selectedBlocks: number) =>
  vi.fn(async (scope: ReadScope) => ({
    scope,
    capture: { blocks: Array.from({ length: scope === 'selection' ? selectedBlocks : 5 }, (_, index) => `b${index + 1}`) },
  }));

describe('readSelectionOrPage', () => {
  it('uses the selected text when there is some', async () => {
    const reader = read(2);

    await expect(readSelectionOrPage(reader)).resolves.toMatchObject({ scope: 'selection', capture: { blocks: ['b1', 'b2'] } });
    expect(reader).toHaveBeenCalledTimes(1);
  });

  it('reads the whole page without a selection', async () => {
    const reader = read(0);

    await expect(readSelectionOrPage(reader)).resolves.toMatchObject({ scope: 'page' });
    expect(reader.mock.calls).toEqual([['selection'], ['page']]);
  });
});
