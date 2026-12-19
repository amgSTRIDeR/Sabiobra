import { describe, expect, it } from 'vitest';
import type { CriterionImportance } from '@sabiobra/contracts';
import type { CriterionStatus, JobExtraction, RequirementMatch } from '@sabiobra/job-analyzer';
import type { FitReport } from './check-fit';
import { fitOverall } from './fit-overall';

const requirement = (text: string, importance: 'required' | 'preferred') => ({
  text,
  importance,
  category: 'skill' as const,
  sourceBlockIds: ['b3'],
});

const extraction: JobExtraction = {
  title: { text: 'QA Lead', sourceBlockIds: ['b1'] },
  company: null,
  workMode: null,
  location: null,
  employmentType: null,
  schedule: null,
  salary: null,
  eligibility: [{ kind: 'hiring_location', text: 'Remote, LATAM only', sourceBlockIds: ['b2'] }],
  requirements: [requirement('TypeScript', 'required'), requirement('Kafka', 'required'), requirement('Go', 'preferred')],
};

const report: FitReport = {
  extraction,
  facts: [{ id: 'f1', text: 'Location: Montevideo, Uruguay' }],
  eligibility: [{ id: 'e1', status: 'meets', factIds: ['f1'] }],
  matches: [
    { id: 'r1', status: 'matched', factIds: ['f1'] },
    { id: 'r2', status: 'not_evidenced', factIds: [] },
    { id: 'r3', status: 'not_evidenced', factIds: [] },
  ],
  matchSkipped: false,
  score: null,
  criteria: [
    { text: 'Contractor or B2B engagement is possible', importance: 'dealbreaker' },
    { text: 'No relocation', importance: 'dealbreaker' },
    { text: 'The posting states the salary', importance: 'nice_to_have' },
  ],
  criteriaResults: [
    { id: 'c1', status: 'unclear', sources: [], quote: '', reason: '' },
    { id: 'c2', status: 'met', sources: [], quote: '', reason: '' },
    { id: 'c3', status: 'not_met', sources: [], quote: '', reason: '' },
  ],
  verdict: { verdict: 'check_first', reasons: ['c1'] },
  usage: [],
};

describe('fitOverall', () => {
  it('weighs every check by its level, unclear as half, and counts the statuses for the ring', () => {
    // Weights: condition 3; dealbreaker 3, nice 1; required 2, preferred 1.
    // Met 3 + 3 + 2, unclear 3 × 0.5, of 3 + 3 + 3 + 1 + 2 + 2 + 1 = 15: 9.5 / 15 = 63.
    expect(fitOverall(report)).toEqual({ score: 63, counts: { not_met: 3, met: 3, unclear: 1, not_checked: 0 } });
  });

  it('leaves out what was not checked from the score and counts it as skipped, the skills too', () => {
    const stopped: FitReport = {
      ...report,
      eligibility: [{ id: 'e1', status: 'fails', factIds: ['f1'] }],
      criteriaResults: report.criteriaResults.map((result) => ({ ...result, status: 'not_checked' as const })),
      matches: null,
      matchSkipped: true,
      verdict: { verdict: 'not_a_fit', reasons: ['e1'] },
    };
    expect(fitOverall(stopped)).toEqual({ score: 0, counts: { not_met: 1, met: 0, unclear: 0, not_checked: 6 } });
  });

  it('has no score when nothing was checked', () => {
    const empty: FitReport = { ...report, facts: [], eligibility: [], matches: null, criteria: [], criteriaResults: [] };
    expect(fitOverall(empty)).toEqual({ score: null, counts: { not_met: 0, met: 0, unclear: 0, not_checked: 0 } });
  });

  it('keeps the score between 0 and 100, at 100 only when all is met and at 0 only when nothing is', () => {
    const statuses: CriterionStatus[] = ['met', 'not_met', 'unclear', 'not_checked'];
    const levels: CriterionImportance[] = ['dealbreaker', 'important', 'nice_to_have'];
    const matchStatuses: RequirementMatch['status'][] = ['matched', 'partial', 'unknown', 'not_evidenced'];
    for (const status of statuses) {
      for (const level of levels) {
        for (const match of matchStatuses) {
          const each: FitReport = {
            ...report,
            eligibility: [],
            criteria: [{ text: 'A criterion', importance: level }],
            criteriaResults: [{ id: 'c1', status, sources: [], quote: '', reason: '' }],
            matches: [{ id: 'r1', status: match, factIds: [] }],
            extraction: { ...extraction, requirements: [requirement('TypeScript', 'required')] },
          };
          const { score, counts } = fitOverall(each);
          const total = counts.not_met + counts.met + counts.unclear + counts.not_checked;
          expect(total).toBe(2);
          expect(score).not.toBeNull();
          expect(score).toBeGreaterThanOrEqual(0);
          expect(score).toBeLessThanOrEqual(100);
          if (score === 100) expect(counts.met + counts.not_checked).toBe(2);
          if (score === 0) expect(counts.not_met + counts.not_checked).toBe(2);
        }
      }
    }
  });
});
