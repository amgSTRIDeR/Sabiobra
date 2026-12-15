import { describe, expect, it } from 'vitest';
import { criteriaVerdict, fitScore, fitVerdict, type CriterionResult, type RequirementMatch } from './fit';
import type { EligibilityCheck } from './eligibility';

type Importance = 'required' | 'preferred' | 'unclear';
type Status = RequirementMatch['status'];

function scored(pairs: [Importance, Status][]) {
  return fitScore(
    pairs.map(([importance]) => ({ importance })),
    pairs.map(([, status], index) => ({ id: `r${index + 1}`, status, factIds: [] })),
  );
}

describe('fitScore', () => {
  it('weighs required items 3 and preferred items 1, with partial as half', () => {
    // (3×1 + 3×0.5 + 1×0) / (3 + 3 + 1) = 4.5 / 7
    const result = scored([
      ['required', 'matched'],
      ['required', 'partial'],
      ['preferred', 'not_evidenced'],
    ]);

    expect(result).toEqual({ score: Math.round((100 * 4.5) / 7), coverage: 1 });
  });

  it('leaves unclear requirements out of the score', () => {
    expect(
      scored([
        ['required', 'matched'],
        ['unclear', 'not_evidenced'],
      ]),
    ).toEqual({ score: 100, coverage: 1 });
  });

  it('leaves unknown matches out and reports them as lower coverage', () => {
    // Assessed: one required matched (3 of 3); coverage by weight: 3 of 4 (≥ 60%).
    expect(
      scored([
        ['required', 'matched'],
        ['preferred', 'unknown'],
      ]),
    ).toEqual({ score: 100, coverage: 0.75 });
  });

  it('gives no score below 60% coverage', () => {
    // Coverage by weight: 1 of 7.
    expect(
      scored([
        ['required', 'unknown'],
        ['required', 'unknown'],
        ['preferred', 'matched'],
      ]),
    ).toEqual({
      score: null,
      coverage: 1 / 7,
    });
  });

  it('gives no score without weighted requirements', () => {
    expect(scored([['unclear', 'matched']])).toEqual({ score: null, coverage: 0 });
    expect(scored([])).toEqual({ score: null, coverage: 0 });
  });

  it('rejects matches that do not line up with the requirements', () => {
    expect(() => fitScore([{ importance: 'required' }], [])).toThrow(RangeError);
  });
});

function verdictOf(pairs: ['dealbreaker' | 'important' | 'nice_to_have', CriterionResult['status']][]) {
  return criteriaVerdict(
    pairs.map(([importance], index) => ({ text: `criterion ${index + 1}`, importance })),
    pairs.map(([, status], index) => ({ id: `c${index + 1}`, status, sources: [], quote: '', reason: '' })),
  );
}

describe('criteriaVerdict', () => {
  it('is "not a fit" when any dealbreaker is not met, naming those criteria', () => {
    expect(
      verdictOf([
        ['dealbreaker', 'unclear'],
        ['dealbreaker', 'not_met'],
        ['important', 'not_met'],
      ]),
    ).toEqual({ verdict: 'not_a_fit', reasons: ['c2'] });
  });

  it('names only the failed dealbreaker when the others were not checked', () => {
    expect(
      verdictOf([
        ['dealbreaker', 'not_met'],
        ['dealbreaker', 'not_checked'],
        ['important', 'not_checked'],
      ]),
    ).toEqual({ verdict: 'not_a_fit', reasons: ['c1'] });
  });

  it('is "check before applying" when no dealbreaker fails but some are unclear', () => {
    expect(
      verdictOf([
        ['dealbreaker', 'met'],
        ['dealbreaker', 'unclear'],
      ]),
    ).toEqual({ verdict: 'check_first', reasons: ['c2'] });
  });

  it('fits when every dealbreaker is met, whatever the other criteria say', () => {
    expect(
      verdictOf([
        ['dealbreaker', 'met'],
        ['important', 'not_met'],
        ['nice_to_have', 'unclear'],
      ]),
    ).toEqual({ verdict: 'fits', reasons: [] });
  });

  it('fits when there are criteria but no dealbreakers', () => {
    expect(verdictOf([['important', 'not_met']])).toEqual({ verdict: 'fits', reasons: [] });
  });

  it('gives no verdict without criteria', () => {
    expect(verdictOf([])).toBeNull();
  });
});

describe('fitVerdict', () => {
  const check = (id: string, status: EligibilityCheck['status']): EligibilityCheck => ({ id, status, factIds: [] });
  const dealbreaker = { text: 'Remote', importance: 'dealbreaker' as const };
  const result = (status: CriterionResult['status']): CriterionResult => ({
    id: 'c1',
    status,
    sources: [],
    quote: '',
    reason: '',
  });

  it('is "not a fit" when the job seeker fails a condition, naming the failed conditions first', () => {
    expect(fitVerdict([check('e1', 'fails'), check('e2', 'unknown')], [dealbreaker], [result('not_met')])).toEqual({
      verdict: 'not_a_fit',
      reasons: ['e1', 'c1'],
    });
  });

  it('is "check before applying" when a condition is unknown, though every criterion fits', () => {
    expect(fitVerdict([check('location', 'unknown')], [dealbreaker], [result('met')])).toEqual({
      verdict: 'check_first',
      reasons: ['location'],
    });
  });

  it('lets a failed dealbreaker outweigh an unknown condition', () => {
    expect(fitVerdict([check('e1', 'unknown')], [dealbreaker], [result('not_met')])).toEqual({
      verdict: 'not_a_fit',
      reasons: ['c1'],
    });
  });

  it('follows the criteria when every condition is met', () => {
    expect(fitVerdict([check('e1', 'meets')], [dealbreaker], [result('unclear')])).toEqual({
      verdict: 'check_first',
      reasons: ['c1'],
    });
  });

  it('fits by the conditions alone when there are no criteria', () => {
    expect(fitVerdict([check('e1', 'meets')], [], [])).toEqual({ verdict: 'fits', reasons: [] });
  });

  it('gives no verdict with neither conditions checked nor criteria', () => {
    expect(fitVerdict([], [], [])).toBeNull();
  });
});
