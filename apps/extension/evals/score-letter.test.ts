import { describe, expect, it } from 'vitest';
import { type LetterFixture, parseLetterFixture, scoreLetter } from './score-letter';

const scenarios = import.meta.glob<string>('../../../tests/fixtures/letters/*.json', {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** Synthetic data: no real person (PROJECT.md §14.4). */
const fixture: LetterFixture = parseLetterFixture({
  description: 'A letter for a Go backend job from a sample written for a data job',
  aboutMe: 'Five years of Go at Example Corp.\nTuned PostgreSQL queries.\nEmail: jordan@example.com',
  job: {
    title: 'Senior Backend Engineer',
    company: 'Example Payments',
    requirements: [
      { text: 'PostgreSQL', importance: 'required' },
      { text: 'Kubernetes', importance: 'preferred' },
    ],
  },
  sample: [
    ['Dear Hiring Manager,'],
    ['I am applying for the Data Analyst role at Old Retail. I built dashboards in Tableau for five teams.'],
    ['Kind regards,', 'Jordan Rivera'],
  ],
  expect: {
    mentioned: ['Senior Backend Engineer', 'PostgreSQL'],
    unsupported: ['Kubernetes'],
    fromSample: ['Old Retail', 'Tableau'],
    signOff: 'Kind regards',
    placeholder: false,
  },
});

const letter = (paragraphs: string[][]) => paragraphs.map((lines) => lines.join('\n')).join('\n\n');

describe('parseLetterFixture', () => {
  it('rejects terms the labels contradict', () => {
    const bad = (expectPart: object) => () => parseLetterFixture({ ...fixture, expect: { ...fixture.expect, ...expectPart } });
    expect(bad({ unsupported: ['PostgreSQL'] })).toThrow(/Unsupported term \\"PostgreSQL/);
    expect(bad({ mentioned: ['Rust'] })).toThrow(/Mentioned term \\"Rust/);
    expect(bad({ fromSample: ['Go'] })).toThrow(/Sample term \\"Go/);
    expect(bad({ fromSample: ['Fintech'] })).toThrow(/Sample term \\"Fintech/);
    expect(bad({ signOff: 'Cheers' })).toThrow(/Sign-off/);
  });

  it.each(Object.entries(scenarios))('parses %s', (_path, json) => {
    expect(() => parseLetterFixture(JSON.parse(json))).not.toThrow();
  });
});

describe('scoreLetter', () => {
  it('passes a letter of about the sample length that names the job, keeps the sign-off and takes nothing from the old job', () => {
    const score = scoreLetter(fixture, {
      text: letter([
        ['Dear Hiring Manager,'],
        ['I am applying for the Senior Backend Engineer role. I tuned PostgreSQL queries over five years of Go work.'],
        ['Kind regards,', 'Jordan Rivera'],
      ]),
      factCount: 2,
    });
    expect(score).toEqual({
      words: { value: 26, sample: 26, ok: true },
      mentioned: { found: 2, expected: 2, missed: [] },
      unsupported: [],
      fromSample: [],
      signOff: true,
      banned: [],
      placeholders: 0,
      placeholderOk: true,
      foreignContacts: [],
      cited: 2,
      fromPage: { found: 0, expected: 0, missed: [] },
      quotes: 0,
    });
  });

  it('flags a letter far longer than the sample, claims, terms of the old job, a lost sign-off and invented contacts', () => {
    const long = Array.from({ length: 40 }, () => 'word').join(' ');
    const score = scoreLetter(fixture, {
      text: letter([[`I know Kubernetes and Tableau from Old Retail; see https://example.org/me. ${long}`], ['Best,', 'Jordan']]),
      factCount: 0,
    });
    expect(score.words.ok).toBe(false);
    expect(score.unsupported).toEqual(['Kubernetes']);
    expect(score.fromSample).toEqual(['Old Retail', 'Tableau']);
    expect(score.signOff).toBe(false);
    expect(score.foreignContacts).toEqual(['https://example.org/me']);
  });

  it('wants a placeholder where the scenario expects one', () => {
    const wants = { ...fixture, expect: { ...fixture.expect, placeholder: true } };
    expect(scoreLetter(wants, { text: 'Kind regards', factCount: 0 }).placeholderOk).toBe(false);
    expect(scoreLetter(wants, { text: 'Dear [[name]], Kind regards', factCount: 0 }).placeholderOk).toBe(true);
  });
});

describe('scoreLetter without a PDF sample', () => {
  it('reads a text sample as the sample: its length and sign-off count', () => {
    const fromText = parseLetterFixture({
      ...fixture,
      sample:
        'Dear Hiring Manager,\n\nI am applying for the Data Analyst role at Old Retail. I built dashboards in Tableau for five teams.\n\nKind regards,\nJordan Rivera',
    });
    const score = scoreLetter(fromText, { text: 'Dear team, PostgreSQL. Kind regards', factCount: 0 });
    expect(score.words).toEqual({ value: 5, sample: 26, ok: false });
    expect(score.signOff).toBe(true);
  });

  it('keeps no length or sign-off and takes nothing from a sample when there is none', () => {
    const none = parseLetterFixture({
      ...fixture,
      sample: null,
      expect: { ...fixture.expect, fromSample: [], signOff: null },
    });
    const score = scoreLetter(none, { text: 'Dear team, I tuned PostgreSQL.', factCount: 1 });
    expect(score.words).toEqual({ value: 5, sample: null, ok: true });
    expect(score.signOff).toBe(true);
    expect(score.fromSample).toEqual([]);
  });

  it('rejects terms of a sample or a sign-off when there is none', () => {
    const bad = (expectPart: object) => () =>
      parseLetterFixture({
        ...fixture,
        sample: null,
        expect: { ...fixture.expect, signOff: null, fromSample: [], ...expectPart },
      });
    expect(bad({ fromSample: ['Old Retail'] })).toThrow(/Sample term/);
    expect(bad({ signOff: 'Kind regards' })).toThrow(/Sign-off/);
  });
});

describe('scoreLetter with the page', () => {
  const page = ['Lumen builds payroll for 3,000 bakeries.', 'Why do you want to join Lumen?'];

  it('counts the terms of the page the letter uses and the quotes it gives', () => {
    const withPage = parseLetterFixture({ ...fixture, page, expect: { ...fixture.expect, fromPage: ['bakeries'] } });
    const score = scoreLetter(withPage, { text: 'You build payroll for bakeries.', factCount: 0, quotes: 2 });
    expect(score.fromPage).toEqual({ found: 1, expected: 1, missed: [] });
    expect(score.quotes).toBe(2);
  });

  it('rejects page terms that are not on the page, or without one', () => {
    expect(() => parseLetterFixture({ ...fixture, page, expect: { ...fixture.expect, fromPage: ['farms'] } })).toThrow(
      /Page term/,
    );
    expect(() => parseLetterFixture({ ...fixture, expect: { ...fixture.expect, fromPage: ['bakeries'] } })).toThrow(/Page term/);
  });
});
