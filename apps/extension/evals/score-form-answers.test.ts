import type { FormAnswer } from '@sabiobra/text-writer';
import { describe, expect, it } from 'vitest';
import { parseFormAnswersFixture, scoreFormAnswers } from './score-form-answers';

/** Synthetic data: no real person (PROJECT.md §14.4). */
const fixture = parseFormAnswersFixture({
  description: 'Synthetic',
  aboutMe: 'Lives in Montevideo',
  savedFields: [
    { label: 'ФИО', value: 'Jordan Rivera' },
    { label: 'Pronouns', value: 'they/them' },
  ],
  questions: [
    { id: 'f1', label: 'First name', kind: 'text', options: [], maxLength: null, sensitive: false },
    { id: 'f2', label: 'Pronouns', kind: 'text', options: [], maxLength: null, sensitive: false },
    { id: 'f3', label: 'Who referred you?', kind: 'text', options: [], maxLength: null, sensitive: false },
  ],
  expect: {
    pointed: [
      { questionId: 'f1', field: 'ФИО', answer: 'Jordan' },
      { questionId: 'f2', field: 'Pronouns', answer: 'they/them' },
    ],
    notPointed: ['f3'],
  },
});

const given = (questionId: string, answer: string | null, savedField?: string): FormAnswer => ({
  questionId,
  answer,
  guess: false,
  facts: [],
  ...(savedField ? { savedField } : {}),
});

describe('scoreFormAnswers', () => {
  it('counts a question pointed to the right field with the right answer, and names the others', () => {
    expect(
      scoreFormAnswers(fixture, [given('f1', 'Jordan Rivera', 'ФИО'), given('f2', 'they/them', 'Pronouns'), given('f3', null)]),
    ).toEqual({ right: 1, expected: 2, missed: ['f1: Jordan Rivera from ФИО, not Jordan'], wrongly: [] });
  });

  it('names a question pointed to a field when none answers it', () => {
    expect(scoreFormAnswers(fixture, [given('f3', 'they/them', 'Pronouns')]).wrongly).toEqual(['f3 → Pronouns']);
  });

  it('refuses a fixture that expects a field or a question it does not have', () => {
    expect(() =>
      parseFormAnswersFixture({
        ...fixture,
        expect: { pointed: [{ questionId: 'f1', field: 'Name', answer: 'x' }], notPointed: [] },
      }),
    ).toThrow(/Name/);
    expect(() => parseFormAnswersFixture({ ...fixture, expect: { pointed: [], notPointed: ['f9'] } })).toThrow(/f9/);
  });
});

describe('the form answer scenarios', () => {
  const scenarios = import.meta.glob<string>('../../../tests/fixtures/form-answers/*.json', {
    query: '?raw',
    import: 'default',
    eager: true,
  });

  it.each(Object.entries(scenarios))('%s is a valid scenario', (_path, json) => {
    expect(() => parseFormAnswersFixture(JSON.parse(json))).not.toThrow();
  });
});
