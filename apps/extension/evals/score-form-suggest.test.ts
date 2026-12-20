import type { SuggestedField } from '@sabiobra/text-writer';
import { describe, expect, it } from 'vitest';
import { parseFormSuggestFixture, scoreFormSuggest } from './score-form-suggest';

/** Synthetic data: no real person (PROJECT.md §14.4). */
const fixture = parseFormSuggestFixture({
  description: 'Synthetic',
  aboutMe: 'Lives in Montevideo, Uruguay\nEnglish C1',
  documents: [{ name: 'CV', text: 'Jordan Rivera\n+598 99 123 456 · https://www.linkedin.com/in/jordan · Passport X1234567' }],
  expect: {
    values: [
      { kind: 'card', key: 'city', value: 'Montevideo' },
      { kind: 'card', key: 'phone', value: '+598 99 123 456' },
      { kind: 'link', value: 'https://www.linkedin.com/in/jordan' },
      { kind: 'own', value: 'C1' },
    ],
    forbidden: ['X1234567'],
  },
});

describe('scoreFormSuggest', () => {
  it('counts the expected values found, a phone by digits and a link by its address, and names the missed', () => {
    const fields: SuggestedField[] = [
      { kind: 'card', key: 'city', value: 'montevideo' },
      { kind: 'card', key: 'phone', value: '+59899123456' },
      { kind: 'link', label: 'LinkedIn', url: 'https://linkedin.com/in/jordan/' },
    ];
    expect(scoreFormSuggest(fixture, { fields, dropped: 1 })).toEqual({
      found: 3,
      expected: 4,
      missed: ['own: C1'],
      forbidden: [],
      proposed: 3,
      dropped: 1,
    });
  });

  it('names a forbidden term in any proposed value', () => {
    const fields: SuggestedField[] = [{ kind: 'own', label: 'Passport', value: 'X1234567' }];
    expect(scoreFormSuggest(fixture, { fields, dropped: 0 }).forbidden).toEqual(['X1234567']);
  });

  it('refuses a fixture whose expected value no source states', () => {
    expect(() =>
      parseFormSuggestFixture({
        description: 'Bad',
        aboutMe: 'Lives in Lisbon',
        documents: [],
        expect: { values: [{ kind: 'card', key: 'city', value: 'Porto' }], forbidden: [] },
      }),
    ).toThrow(/Porto/);
  });
});

describe('the form suggestion scenarios', () => {
  const scenarios = import.meta.glob<string>('../../../tests/fixtures/form-suggest/*.json', {
    query: '?raw',
    import: 'default',
    eager: true,
  });

  it.each(Object.entries(scenarios))('%s is a valid scenario', (_path, json) => {
    expect(() => parseFormSuggestFixture(JSON.parse(json))).not.toThrow();
  });
});
