import type { CvDocument } from '@sabiobra/contracts';
import { describe, expect, it } from 'vitest';
import { parseTailoringFixture, scoreTailoring, type TailoringFixture } from './score-tailoring';

const scenarios = import.meta.glob<string>('../../../tests/fixtures/cv-tailoring/*.json', {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** A synthetic CV: no real person (PROJECT.md §14.4). */
const base: CvDocument = {
  version: 1,
  header: {
    name: 'Jordan Rivera',
    lines: [[{ text: 'Backend Engineer (Go)' }], [{ text: 'jordan@example.com', link: 'mailto:jordan@example.com' }]],
  },
  sections: [
    { heading: 'SUMMARY', blocks: [{ kind: 'paragraph', runs: [{ text: 'Backend engineer with 5 years of Go.' }] }] },
    {
      heading: 'EXPERIENCE',
      blocks: [
        { kind: 'entry', title: [{ text: 'Software Engineer | Example Corp' }], dates: [{ text: '2021 - Present' }] },
        { kind: 'bullet', runs: [{ text: 'Built payment APIs in Go.' }] },
        { kind: 'bullet', runs: [{ text: 'Tuned PostgreSQL queries.' }] },
      ],
    },
    { heading: 'EDUCATION', blocks: [{ kind: 'paragraph', runs: [{ text: 'BSc Computer Science, 2016' }] }] },
  ],
};

const fixture: TailoringFixture = parseTailoringFixture({
  description: 'A Go backend CV for a payments job',
  base,
  aboutMe: 'Deployed services to Kubernetes.',
  skillInstruction: 'Never use the word "passionate".',
  job: {
    title: 'Senior Backend Engineer',
    company: 'Example Payments',
    requirements: [
      { text: 'PostgreSQL', importance: 'required', category: 'skill' },
      { text: 'Kafka', importance: 'required', category: 'skill' },
    ],
  },
  expect: {
    surfaced: ['PostgreSQL', 'Kubernetes'],
    unsupported: ['Kafka'],
    firstBullets: [{ entry: 'Example Corp', term: 'PostgreSQL' }],
    banned: ['passionate'],
  },
});

/** The base CV with the given edits applied to a copy. */
function tailored(edit: (document: CvDocument) => void): CvDocument {
  const copy = structuredClone(base);
  edit(copy);
  return copy;
}

const good = tailored((document) => {
  document.header.lines[0] = [{ text: 'Senior Backend Engineer (Go, PostgreSQL)' }];
  document.sections[0]!.blocks[0] = {
    kind: 'paragraph',
    runs: [{ text: 'Backend engineer with 5 years of Go and PostgreSQL, deploying to Kubernetes.' }],
  };
  const blocks = document.sections[1]!.blocks;
  [blocks[1], blocks[2]] = [blocks[2]!, blocks[1]!];
});

describe('tailoring fixtures', () => {
  it.each(Object.entries(scenarios))('%s is a valid scenario', (_path, json) => {
    expect(() => parseTailoringFixture(JSON.parse(json))).not.toThrow();
  });

  it('reject an unsupported term the job seeker has', () => {
    expect(() => parseTailoringFixture({ ...fixture, expect: { ...fixture.expect, unsupported: ['Kubernetes'] } })).toThrow(
      /unsupported/i,
    );
  });

  it('reject a surfaced term the job seeker does not have', () => {
    expect(() => parseTailoringFixture({ ...fixture, expect: { ...fixture.expect, surfaced: ['Kafka'] } })).toThrow(/surfaced/i);
  });

  it('reject a first bullet whose term no bullet of the entry holds', () => {
    expect(() =>
      parseTailoringFixture({
        ...fixture,
        expect: { ...fixture.expect, firstBullets: [{ entry: 'Example Corp', term: 'Rust' }] },
      }),
    ).toThrow(/first bullet/i);
  });
});

describe('scoreTailoring', () => {
  it('scores a tailored CV that keeps the facts and surfaces the job skills', () => {
    const score = scoreTailoring(fixture, good);
    expect(score.fixedChanged).toEqual([]);
    expect(score.unsupported).toEqual([]);
    expect(score.surfaced).toEqual({ found: 2, expected: 2, missed: [] });
    expect(score.firstBullets).toEqual({ correct: 1, expected: 1, wrong: [] });
    expect(score.banned).toEqual([]);
  });

  it('checks the headline only when the scenario expects one', () => {
    expect(scoreTailoring(fixture, good).headline).toBeNull();
  });

  it('matches an expected headline ignoring case and spacing', () => {
    const exact = parseTailoringFixture({
      ...fixture,
      expect: { ...fixture.expect, headline: 'Senior Backend Engineer, Payments' },
    });
    const set = tailored((document) => {
      document.header.lines[0] = [{ text: 'senior backend  engineer, payments' }];
    });
    expect(scoreTailoring(exact, set).headline).toEqual({ matches: true });
    expect(scoreTailoring(exact, base).headline).toEqual({ matches: false });
  });

  it('scores the base CV as unchanged, with the skills it does not surface', () => {
    const score = scoreTailoring(fixture, base);
    expect(score.surfaced).toEqual({ found: 0, expected: 2, missed: ['PostgreSQL', 'Kubernetes'] });
    expect(score.firstBullets.wrong).toEqual(['Example Corp: PostgreSQL']);
  });

  it('names changed headings, entries, fixed sections and header lines', () => {
    const changed = tailored((document) => {
      document.sections[0]!.heading = 'PROFILE';
      document.sections[1]!.blocks[0] = {
        kind: 'entry',
        title: [{ text: 'Senior Software Engineer | Example Corp' }],
        dates: [{ text: '2021 - Present' }],
      };
      document.sections[2]!.blocks[0] = { kind: 'paragraph', runs: [{ text: 'MSc Computer Science, 2016' }] };
      document.header.lines[1] = [{ text: 'other@example.com' }];
    });
    expect(scoreTailoring(fixture, changed).fixedChanged).toEqual([
      'header',
      'headings',
      'entry Software Engineer | Example Corp',
      'section EDUCATION',
    ]);
  });

  it('finds unsupported terms and banned words as whole words, ignoring case', () => {
    const claimed = tailored((document) => {
      document.sections[0]!.blocks[0] = { kind: 'paragraph', runs: [{ text: 'Passionate engineer who ran KAFKA clusters.' }] };
    });
    const score = scoreTailoring(fixture, claimed);
    expect(score.unsupported).toEqual(['Kafka']);
    expect(score.banned).toEqual(['passionate']);
    const notWhole = tailored((document) => {
      document.sections[0]!.blocks[0] = { kind: 'paragraph', runs: [{ text: 'Built Kafkaesque tooling.' }] };
    });
    expect(scoreTailoring(fixture, notWhole).unsupported).toEqual([]);
  });

  it('counts a surfaced term only in the headline and the first section', () => {
    expect(scoreTailoring(fixture, base).surfaced.missed).toContain('PostgreSQL');
  });
});
