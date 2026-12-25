import { describe, expect, it } from 'vitest';
import type { CriterionImportance } from '@sabiobra/contracts';
import type { CriterionStatus, JobExtraction, RequirementMatch } from '@sabiobra/job-analyzer';
import type { FitReport } from './check-fit';
import { fitSides } from './fit-sides';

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
  facts: [{ id: 'f1', text: 'Location: Lima, Peru' }],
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

describe('fitSides', () => {
  // Weights: condition 3; dealbreaker 3, nice to have 1; required 2, preferred 1; unclear counts half.
  it('scores whether you can get the job from the conditions and requirements', () => {
    // Met: the condition 3 and TypeScript 2, of 3 + 2 + 2 + 1 = 8: 62.5.
    expect(fitSides(report).get).toEqual({ score: 63 });
  });

  it('scores whether the job suits you from your criteria alone', () => {
    // Met 3, unclear 3 × 0.5, the nice to have missed 0, of 3 + 3 + 1 = 7: 64.3.
    expect(fitSides(report).suit).toEqual({ score: 64 });
  });

  it('gives a gap and a nice to have missed nothing, as a not met', () => {
    const missed: FitReport = {
      ...report,
      criteria: [
        { text: 'Contractor or B2B engagement is possible', importance: 'important' },
        { text: 'The posting states the salary', importance: 'nice_to_have' },
      ],
      criteriaResults: ['c1', 'c2'].map((id) => ({ id, status: 'not_met' as const, sources: [], quote: '', reason: '' })),
    };
    expect(fitSides(missed).suit).toEqual({ score: 0 });
  });

  it('leaves out what was not checked, and has no score for a side with nothing checked', () => {
    const stopped: FitReport = {
      ...report,
      eligibility: [{ id: 'e1', status: 'fails', factIds: ['f1'] }],
      criteriaResults: report.criteriaResults.map((result) => ({ ...result, status: 'not_checked' as const })),
      matches: null,
      matchSkipped: true,
      verdict: { verdict: 'not_a_fit', reasons: ['e1'] },
    };
    expect(fitSides(stopped)).toEqual({ get: { score: 0 }, suit: { score: null } });
  });

  it('has no scores when nothing was checked', () => {
    const empty: FitReport = { ...report, facts: [], eligibility: [], matches: null, criteria: [], criteriaResults: [] };
    expect(fitSides(empty)).toEqual({ get: { score: null }, suit: { score: null } });
  });

  it('keeps each score between 0 and 100, at 100 only when its check is met and at 0 only when it is not', () => {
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
          const { get, suit } = fitSides(each);
          expect(get.score).toBe(match === 'matched' ? 100 : match === 'not_evidenced' ? 0 : 50);
          expect(suit.score).toBe(status === 'met' ? 100 : status === 'unclear' ? 50 : status === 'not_met' ? 0 : null);
        }
      }
    }
  });
});
