import type { TextBlock } from '@sabiobra/contracts';
import { SchemaInvalidError } from '@sabiobra/contracts';
import { describe, expect, it } from 'vitest';
import { checkPageQuotes, MAX_PAGE_QUOTES } from './page';

/** Synthetic page (PROJECT.md §14.4). */
const page = {
  title: 'Senior Data Analyst — Ferncastle',
  blocks: [
    { id: 'b1', kind: 'heading', text: 'Senior Data Analyst' },
    { id: 'b2', kind: 'text', text: 'Ferncastle helps   small farms sell\ndirectly to restaurants.' },
    { id: 'b3', kind: 'list-item', text: 'Why do you want to join Ferncastle?' },
  ] satisfies TextBlock[],
};

describe('checkPageQuotes', () => {
  it('keeps quotes found in their block, whatever the spacing and case', () => {
    const quotes = [
      { blockId: 'b2', quote: 'helps small farms sell directly to restaurants' },
      { blockId: 'b3', quote: '  Why do you want to join Ferncastle?  ' },
    ];
    expect(checkPageQuotes(quotes, page)).toEqual([
      { blockId: 'b2', quote: 'helps small farms sell directly to restaurants' },
      { blockId: 'b3', quote: 'Why do you want to join Ferncastle?' },
    ]);
  });

  it('rejects a quote its block does not hold, a block that does not exist and an empty quote', () => {
    expect(() => checkPageQuotes([{ blockId: 'b2', quote: 'helps large farms' }], page)).toThrow(SchemaInvalidError);
    expect(() => checkPageQuotes([{ blockId: 'b2', quote: 'Senior Data Analyst' }], page)).toThrow(/not in block b2/);
    expect(() => checkPageQuotes([{ blockId: 'b9', quote: 'Ferncastle' }], page)).toThrow(/does not exist/);
    expect(() => checkPageQuotes([{ blockId: 'b2', quote: ' ' }], page)).toThrow(/empty/);
  });

  it('rejects quotes from the page when the request sent none', () => {
    expect(() => checkPageQuotes([{ blockId: 'b2', quote: 'Ferncastle' }], null)).toThrow(/page/);
    expect(checkPageQuotes([], null)).toEqual([]);
  });

  it('drops repeats and rejects more quotes than the bound', () => {
    const quote = { blockId: 'b2', quote: 'small farms' };
    expect(checkPageQuotes([quote, { ...quote, quote: 'Small  farms' }], page)).toEqual([quote]);
    const many = Array.from({ length: MAX_PAGE_QUOTES + 1 }, (_, i) => ({ blockId: 'b2', quote: 'farms '.repeat(i + 1).trim() }));
    expect(() => checkPageQuotes(many, { ...page, blocks: [{ id: 'b2', kind: 'text', text: 'farms '.repeat(40) }] })).toThrow(
      /more than/,
    );
  });
});
