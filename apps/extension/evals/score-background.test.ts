import { describe, expect, it } from 'vitest';
import type { ProposedFact, TidyChange } from '@sabiobra/text-writer';
import { parseBackgroundFixture, scoreExtract, scoreTidy } from './score-background';

const tidy = parseBackgroundFixture({
  kind: 'tidy',
  description: 'Two facts say the same',
  aboutMe: '8 years of QA\nEight years in QA\nEnglish C1',
  expect: { merged: [['f1', 'f2']], untouched: ['f3'], maxChanges: 2 },
});

const change = (factIds: string[], lost: string[] = []): TidyChange => ({
  kind: factIds.length > 1 ? 'merge' : 'shorten',
  factIds,
  before: [],
  after: ['x'],
  lost,
  added: [],
});

describe('scoreTidy', () => {
  it('counts the expected merges found, the changes that touch what should stay, and those that change a fact', () => {
    if (tidy.kind !== 'tidy') throw new Error('tidy fixture');
    expect(scoreTidy(tidy, [change(['f1', 'f2']), change(['f3'], ['c1'])])).toEqual({
      changes: 2,
      merges: { found: 1, expected: 1 },
      touched: ['f3 (shorten)'],
      flagged: 1,
      flags: [{ lost: ['c1'], added: [] }],
      overMax: false,
    });
    expect(scoreTidy(tidy, [change(['f1']), change(['f2']), change(['f3'])])).toMatchObject({
      merges: { found: 0, expected: 1 },
      overMax: true,
    });
  });
});

describe('scoreExtract', () => {
  const extract = parseBackgroundFixture({
    kind: 'extract',
    description: 'A short CV',
    document: 'QA Lead | Example Shop · 2019–2024\nalex@example.com\nISTQB Foundation',
    aboutMe: '',
    expect: { mentioned: ['Example Shop', 'ISTQB'], excluded: ['alex@example.com'], minFacts: 2 },
  });

  it('counts the facts, the terms they name, what must not be there and what the document does not hold', () => {
    if (extract.kind !== 'extract') throw new Error('extract fixture');
    const facts: ProposedFact[] = [
      { text: 'QA Lead at Example Shop, 2019–2024', unsupported: [] },
      { text: 'Email alex@example.com', unsupported: [] },
      { text: 'Led a team of 8', unsupported: ['8'] },
    ];
    expect(scoreExtract(extract, facts)).toEqual({
      facts: 3,
      enough: true,
      mentioned: { found: 1, expected: 2, missed: ['ISTQB'] },
      excluded: ['alex@example.com'],
      unsupported: 1,
    });
  });

  it('refuses a fixture whose expected terms are not in its document', () => {
    expect(() =>
      parseBackgroundFixture({
        kind: 'extract',
        description: 'Broken',
        document: 'QA Lead',
        aboutMe: '',
        expect: { mentioned: ['Kafka'], excluded: [], minFacts: 1 },
      }),
    ).toThrow();
  });
});
