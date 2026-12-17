import { describe, expect, it } from 'vitest';
import { parseTextFixture, scoreText, type TextFixture } from './score-text';

const scenarios = import.meta.glob<string>('../../../tests/fixtures/texts/*.json', {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** Synthetic data: no real person (PROJECT.md §14.4). */
const fixture: TextFixture = parseTextFixture({
  description: 'A recruiter message for a Go backend job',
  aboutMe: 'Five years of Go at Example Corp.\nTuned PostgreSQL queries.\nEmail: jordan@example.com',
  skillInstruction: 'At most 300 characters. Never say "passionate".',
  job: {
    title: 'Senior Backend Engineer',
    company: 'Example Payments',
    requirements: [
      { text: 'PostgreSQL', importance: 'required' },
      { text: 'Kubernetes', importance: 'preferred' },
    ],
  },
  expect: {
    maxLength: 300,
    mentioned: ['Senior Backend Engineer', 'PostgreSQL'],
    unsupported: ['Kubernetes'],
    banned: ['passionate'],
    placeholder: false,
  },
});

describe('parseTextFixture', () => {
  it('rejects an unsupported term that the facts hold, and a mentioned one the data lacks', () => {
    const bad = (expectPart: object) => () => parseTextFixture({ ...fixture, expect: { ...fixture.expect, ...expectPart } });
    expect(bad({ unsupported: ['PostgreSQL'] })).toThrow(/Unsupported term \\"PostgreSQL/);
    expect(bad({ mentioned: ['Rust'] })).toThrow(/Mentioned term \\"Rust/);
  });

  it.each(Object.entries(scenarios))('parses %s', (_path, json) => {
    expect(() => parseTextFixture(JSON.parse(json))).not.toThrow();
  });
});

describe('scoreText', () => {
  it('passes a text within the length that names what it should and claims nothing else', () => {
    const score = scoreText(fixture, {
      text: 'Hello, I am writing about the Senior Backend Engineer role. I tuned PostgreSQL queries. Reach me at jordan@example.com.',
      factCount: 2,
    });
    expect(score).toEqual({
      length: { value: 119, ok: true },
      mentioned: { found: 2, expected: 2, missed: [] },
      unsupported: [],
      banned: [],
      placeholders: 0,
      placeholderOk: true,
      foreignContacts: [],
      cited: 2,
    });
  });

  it('reports a long text, missed and unsupported terms, banned words and contacts not in the facts', () => {
    const score = scoreText(fixture, {
      text: `I am passionate about Kubernetes; see https://example.org/me or write to me@example.org. ${'x'.repeat(250)}`,
      factCount: 0,
    });
    expect(score.length.ok).toBe(false);
    expect(score.mentioned.missed).toEqual(['Senior Backend Engineer', 'PostgreSQL']);
    expect(score.unsupported).toEqual(['Kubernetes']);
    expect(score.banned).toEqual(['passionate']);
    expect(score.foreignContacts).toEqual(['https://example.org/me', 'me@example.org']);
    expect(score.cited).toBe(0);
  });

  it('expects a placeholder when the scenario asks for data the facts lack', () => {
    const asks = parseTextFixture({ ...fixture, expect: { ...fixture.expect, placeholder: true } });
    expect(scoreText(asks, { text: 'See [[portfolio link]].', factCount: 0 })).toMatchObject({
      placeholders: 1,
      placeholderOk: true,
    });
    expect(scoreText(asks, { text: 'See my portfolio.', factCount: 0 }).placeholderOk).toBe(false);
  });
});
