import { describe, expect, it } from 'vitest';
import type { JobExtraction } from '@sabiobra/job-analyzer';
import type { FitReport } from './check-fit';
import { fitSummary } from './fit-summary';

const requirement = (text: string, importance: 'required' | 'preferred' | 'unclear') => ({
  text,
  importance,
  category: 'skill' as const,
  sourceBlockIds: ['b1'],
});

const extraction: JobExtraction = {
  title: null,
  company: null,
  workMode: null,
  location: null,
  employmentType: null,
  schedule: null,
  salary: null,
  eligibility: [],
  requirements: [
    requirement('TypeScript', 'required'),
    requirement('Kafka', 'required'),
    requirement('Go', 'required'),
    requirement('Linear', 'preferred'),
    requirement('Curiosity', 'required'),
  ],
};

const report: FitReport = {
  extraction,
  facts: [{ id: 'f1', text: 'TypeScript, Node.js' }],
  matches: [
    { id: 'r1', status: 'matched', factIds: ['f1'] },
    { id: 'r2', status: 'not_evidenced', factIds: [] },
    { id: 'r3', status: 'partial', factIds: ['f1'] },
    { id: 'r4', status: 'not_evidenced', factIds: [] },
    { id: 'r5', status: 'unknown', factIds: [] },
  ],
  score: { score: 50, coverage: 0.8 },
  criteria: [
    { text: 'Remote from Uruguay', importance: 'dealbreaker' },
    { text: 'Salary above $150k', importance: 'important' },
    { text: 'No US citizenship', importance: 'dealbreaker' },
    { text: 'Contractor possible', importance: 'dealbreaker' },
    { text: 'Small team', importance: 'nice_to_have' },
    { text: 'English only', importance: 'important' },
  ],
  criteriaResults: [
    { id: 'c1', status: 'met', sources: ['location'], quote: '', reason: 'Remote worldwide.' },
    { id: 'c2', status: 'not_met', sources: ['salary'], quote: '', reason: 'Pay is $120k.' },
    { id: 'c3', status: 'not_met', sources: ['e1'], quote: 'Must be a US citizen', reason: 'US citizens only.' },
    { id: 'c4', status: 'unclear', sources: [], quote: '', reason: 'Contract type not stated.' },
    { id: 'c5', status: 'unclear', sources: [], quote: '', reason: 'Team size not stated.' },
    { id: 'c6', status: 'met', sources: ['r9'], quote: '', reason: '' },
  ],
  verdict: { verdict: 'not_a_fit', reasons: ['c3'] },
  matchSkipped: false,
  usage: [],
};

describe('fitSummary', () => {
  const summary = fitSummary(report);

  it('lists criteria that are not met with their reasons, dealbreakers first', () => {
    expect(summary.notMet).toEqual([
      { criterion: 'No US citizenship', quote: 'Must be a US citizen', reason: 'US citizens only.', dealbreaker: true },
      { criterion: 'Salary above $150k', quote: '', reason: 'Pay is $120k.', dealbreaker: false },
    ]);
  });

  it('lists required skills that About me does not show', () => {
    expect(summary.missingRequired).toEqual(['Kafka']);
  });

  it('lists unclear criteria except nice-to-haves', () => {
    expect(summary.unclear).toEqual([
      { criterion: 'Contractor possible', quote: '', reason: 'Contract type not stated.', dealbreaker: true },
    ]);
  });

  // Partly shown skills are a judgement call, not a reason to skip a job; they stay in the details.
  it('keeps partly shown skills out of the summary', () => {
    expect(JSON.stringify(summary)).not.toContain('Go');
  });

  it('lists met criteria by their text', () => {
    expect(summary.met).toEqual(['Remote from Uruguay', 'English only']);
  });

  it('leaves criteria that were not checked out of every list', () => {
    const notChecked = report.criteriaResults.map((result) => ({ ...result, status: 'not_checked' as const }));

    expect(fitSummary({ ...report, criteriaResults: notChecked })).toMatchObject({ notMet: [], unclear: [], met: [] });
  });

  it('has no missing skills without a match', () => {
    expect(fitSummary({ ...report, matches: null, score: null }).missingRequired).toEqual([]);
  });
});
