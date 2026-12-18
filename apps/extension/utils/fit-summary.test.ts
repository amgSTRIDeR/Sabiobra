import { describe, expect, it } from 'vitest';
import type { JobExtraction } from '@sabiobra/job-analyzer';
import type { FitReport } from './check-fit';
import { checkPoints, ELIGIBILITY_LINE, fitSummary } from './fit-summary';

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
  eligibility: [],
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

  it('names a criterion by its title when it has one, keeping its text for a closer look', () => {
    const titled = {
      ...report,
      criteria: report.criteria.map((criterion, index) =>
        index === 1 || index === 5 ? { ...criterion, title: index === 1 ? 'Salary' : 'English' } : criterion,
      ),
    };
    const named = fitSummary(titled);

    expect(named.notMet[1]).toEqual({
      criterion: 'Salary',
      text: 'Salary above $150k',
      quote: '',
      reason: 'Pay is $120k.',
      dealbreaker: false,
    });
    expect(named.met).toEqual(['Remote from Uruguay', 'English']);
    expect(checkPoints(named)[1]).toEqual({
      tone: 'not_a_fit',
      title: 'Salary',
      detail: 'Pay is $120k.',
      full: 'Salary above $150k',
    });
  });

  it('has no missing skills without a match', () => {
    expect(fitSummary({ ...report, matches: null, score: null }).missingRequired).toEqual([]);
  });
});

describe('fitSummary with the eligibility check', () => {
  const job: JobExtraction = {
    ...extraction,
    location: { text: 'Remote', sourceBlockIds: ['b2'] },
    eligibility: [{ kind: 'citizenship', text: 'US citizens only', sourceBlockIds: ['b3'] }],
  };
  const summary = fitSummary({
    ...report,
    extraction: job,
    facts: [
      { id: 'f1', text: 'Location: Montevideo, Uruguay.' },
      { id: 'f2', text: 'Citizenship: Russian.' },
    ],
    eligibility: [
      { id: 'e1', status: 'fails', factIds: ['f1', 'f2'] },
      { id: 'location', status: 'unknown', factIds: [] },
    ],
  });

  it('lists a failed condition first, in the job words, with the About me facts that decide it', () => {
    expect(summary.notMet[0]).toEqual({
      criterion: 'Eligibility condition',
      quote: 'US citizens only',
      reason: 'Background: Location: Montevideo, Uruguay. · Citizenship: Russian.',
      dealbreaker: true,
    });
  });

  it('lists an unknown place of hiring first among the unclear ones, with advice to ask the recruiter', () => {
    expect(summary.unclear[0]).toEqual({
      criterion: 'Eligibility condition',
      quote: 'Remote',
      reason: 'The posting does not say whether it hires where you live; ask the recruiter',
      dealbreaker: true,
    });
  });

  it('says About me does not show an unknown condition of another kind', () => {
    const unclear = fitSummary({
      ...report,
      extraction: job,
      eligibility: [{ id: 'e1', status: 'unknown', factIds: [] }],
    }).unclear;

    expect(unclear[0]?.reason).toBe('Your background does not show it');
  });

  it('lists the conditions met by their words', () => {
    const met = fitSummary({ ...report, extraction: job, eligibility: [{ id: 'e1', status: 'meets', factIds: ['f1'] }] }).met;

    expect(met[0]).toBe('US citizens only');
  });
});

describe('checkPoints', () => {
  it('names what rules the job out first, then what to check', () => {
    expect(checkPoints(fitSummary(report))).toEqual([
      { tone: 'not_a_fit', title: 'No US citizenship', detail: '“Must be a US citizen”' },
      { tone: 'not_a_fit', title: 'Salary above $150k', detail: 'Pay is $120k.' },
      { tone: 'not_a_fit', title: 'Missing skills', detail: 'Kafka' },
      { tone: 'check_first', title: 'Contractor possible', detail: 'Contract type not stated.' },
    ]);
  });

  it('titles a condition by the job words and details it by About me', () => {
    const condition = {
      criterion: ELIGIBILITY_LINE,
      quote: 'Remote, Brazil only',
      reason: 'Background: Lives in Uruguay',
      dealbreaker: true,
    };

    expect(checkPoints({ notMet: [condition], missingRequired: [], unclear: [], met: [] })).toEqual([
      { tone: 'not_a_fit', title: '“Remote, Brazil only”', detail: 'Background: Lives in Uruguay' },
    ]);
  });
});
