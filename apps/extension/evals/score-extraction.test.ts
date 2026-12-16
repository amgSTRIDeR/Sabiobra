import { describe, expect, it } from 'vitest';
import type { PageCapture } from '@sabiobra/contracts';
import type { JobExtraction } from '@sabiobra/job-analyzer';
import { parseExpected, scoreExtraction } from './score-extraction';

const capture: PageCapture = {
  url: 'https://jobs.example.com/1',
  title: 'Engineer',
  language: 'en',
  blocks: [
    { id: 'b1', kind: 'heading', text: 'Backend Engineer' },
    { id: 'b2', kind: 'list-item', text: 'Ship features daily behind flags.' },
    { id: 'b3', kind: 'list-item', text: '5+ years of TypeScript' },
    { id: 'b4', kind: 'list-item', text: 'Kafka is a plus' },
    { id: 'b5', kind: 'text', text: 'We hire only in the US. We do not sponsor visas.' },
    { id: 'b6', kind: 'list-item', text: 'Clear writing' },
  ],
  truncated: false,
  selectedBlockIds: [],
};

const expected = parseExpected({
  description: 'Test posting',
  title: 'Backend Engineer',
  requirements: [
    { text: '5+ years of TypeScript', importance: 'required', evidence: '5+ years of TypeScript' },
    { text: 'Kafka', importance: 'preferred', evidence: 'Kafka is a plus' },
    { text: 'Clear writing', importance: 'required', evidence: 'Clear writing' },
  ],
  eligibility: [
    { kind: 'hiring_location', evidence: 'We hire only in the US.' },
    { kind: 'visa_sponsorship', evidence: 'We do not sponsor visas.' },
  ],
  notRequirements: ['Ship features daily behind flags.'],
  mustNotCapture: [],
});

const requirement = (sourceBlockIds: string[], importance: 'required' | 'preferred' | 'unclear' = 'required') => ({
  text: 'x',
  importance,
  category: 'skill' as const,
  sourceBlockIds,
});

const extraction: JobExtraction = {
  title: { text: 'backend engineer', sourceBlockIds: ['b1'] },
  company: null,
  workMode: null,
  location: null,
  employmentType: null,
  schedule: null,
  salary: null,
  eligibility: [
    { kind: 'hiring_location', text: 'US only', sourceBlockIds: ['b5'] },
    { kind: 'citizenship', text: 'no visas', sourceBlockIds: ['b5'] },
  ],
  requirements: [requirement(['b3']), requirement(['b4'], 'required'), requirement(['b2']), requirement(['b1'])],
};

describe('scoreExtraction', () => {
  const score = scoreExtraction(capture, extraction, expected);

  it('checks the title regardless of case and spacing', () => {
    expect(score.titleCorrect).toBe(true);
    expect(scoreExtraction(capture, { ...extraction, title: null }, expected).titleCorrect).toBe(false);
  });

  it('counts expected requirements found through their cited blocks, and those with the right importance', () => {
    expect(score.requirements).toEqual({ expected: 3, found: 2, importanceCorrect: 1 });
  });

  it('counts extracted requirements that cite text the fixture marks as not a requirement', () => {
    expect(score.notRequirementsExtracted).toBe(1);
    expect(score.extractedNotRequirements).toEqual(['Ship features daily behind flags.']);
  });

  it('counts other extracted requirements that match no expected one', () => {
    expect(score.unexpectedRequirements).toBe(1);
  });

  it('counts expected eligibility conditions found with the right kind', () => {
    expect(score.eligibility).toEqual({ expected: 2, found: 1, unexpected: 1 });
  });

  // "Brazil (Remote)" taken for a hiring condition: a condition the posting does not state.
  it('counts extracted conditions that match no expected one, such as a location label', () => {
    const label = { kind: 'hiring_location' as const, text: 'Brazil (Remote)', sourceBlockIds: ['b1'] };

    expect(scoreExtraction(capture, { ...extraction, eligibility: [label] }, expected).eligibility).toEqual({
      expected: 2,
      found: 0,
      unexpected: 1,
    });
  });
});

describe('scoreExtraction on a block with several requirements', () => {
  const compound: PageCapture = {
    ...capture,
    blocks: [{ id: 'b1', kind: 'list-item', text: '2+ years as an engineer; SaaS experience preferred.' }],
  };
  const labels = parseExpected({
    description: 'Compound',
    title: 'T',
    requirements: [
      { text: '2+ years', importance: 'required', evidence: '2+ years as an engineer' },
      { text: 'SaaS', importance: 'preferred', evidence: 'SaaS experience preferred' },
    ],
    mustNotCapture: [],
  });
  const split = (importances: ('required' | 'preferred')[]) => ({
    ...extraction,
    requirements: importances.map((importance) => requirement(['b1'], importance)),
  });

  it('credits each label whose importance one of the items citing its block has', () => {
    expect(scoreExtraction(compound, split(['required', 'preferred']), labels).requirements.importanceCorrect).toBe(2);
  });

  it('credits only one label when the block became one item', () => {
    expect(scoreExtraction(compound, split(['required']), labels).requirements.importanceCorrect).toBe(1);
  });

  it('names the missed labels and those with the wrong importance', () => {
    const score = scoreExtraction(compound, split(['required']), {
      ...labels,
      requirements: [...labels.requirements, { text: 'Go', importance: 'required', evidence: 'Go' }],
    });

    expect(score.missed).toEqual(['Go']);
    expect(score.wrongImportance).toEqual(['SaaS (expected preferred)']);
  });
});

describe('parseExpected', () => {
  it('fills the optional lists of older fixtures', () => {
    const older = parseExpected({
      description: 'Old',
      title: 'T',
      requirements: [{ text: 'a', importance: 'required', evidence: 'a' }],
      mustNotCapture: [],
    });

    expect([older.eligibility, older.notRequirements]).toEqual([[], []]);
  });
});
