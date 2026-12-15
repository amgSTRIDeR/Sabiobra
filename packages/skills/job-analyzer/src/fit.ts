import type { CriterionImportance } from '@sabiobra/contracts';
import type { EligibilityCheck } from './eligibility';
import type { RequirementImportance } from './extraction';

export type MatchStatus = 'matched' | 'partial' | 'not_evidenced' | 'unknown';

/** How one requirement (by its ID `r1`, `r2`, … in extraction order) compares with the user's facts. */
export interface RequirementMatch {
  id: string;
  status: MatchStatus;
  /** IDs of the About me lines (`f1`, `f2`, …) that support the status. */
  factIds: string[];
}

/** `not_checked`: left out after a dealbreaker was not met; the model never gives it. */
export type CriterionStatus = 'met' | 'not_met' | 'unclear' | 'not_checked';

/** How the job meets one of the user's criteria (by its ID `c1`, `c2`, … in the user's order). */
export interface CriterionResult {
  id: string;
  status: CriterionStatus;
  /** IDs of the extracted job items that support the status, such as `e1`, `r3` or `location`. */
  sources: string[];
  /** The job's own words that decide a met or not met status, checked against the cited items; may be empty. */
  quote: string;
  /** A short reason written by the model. */
  reason: string;
}

// PROJECT.md §10.1. Weights and the threshold are fixed until settings exist.
const WEIGHTS: Record<RequirementImportance, number> = { required: 3, preferred: 1, unclear: 0 };
const MATCH_VALUES: Record<Exclude<MatchStatus, 'unknown'>, number> = { matched: 1, partial: 0.5, not_evidenced: 0 };
const MIN_COVERAGE = 0.6;

export interface FitScore {
  /** 0–100, or null when too few requirements could be assessed ("not enough data"). */
  score: number | null;
  /** Share of the requirement weight that could be assessed, 0–1. */
  coverage: number;
}

/** An index of evidenced fit, not a hiring probability. `matches` follow the requirements' order. */
export function fitScore(requirements: { importance: RequirementImportance }[], matches: RequirementMatch[]): FitScore {
  if (matches.length !== requirements.length) {
    throw new RangeError('Every requirement needs exactly one match');
  }
  let totalWeight = 0;
  let assessedWeight = 0;
  let earned = 0;
  requirements.forEach((requirement, index) => {
    const weight = WEIGHTS[requirement.importance];
    const status = (matches[index] as RequirementMatch).status;
    totalWeight += weight;
    if (status === 'unknown') return;
    assessedWeight += weight;
    earned += weight * MATCH_VALUES[status];
  });
  const coverage = totalWeight === 0 ? 0 : assessedWeight / totalWeight;
  const score = assessedWeight === 0 || coverage < MIN_COVERAGE ? null : Math.round((100 * earned) / assessedWeight);
  return { score, coverage };
}

export type Verdict = 'not_a_fit' | 'check_first' | 'fits';

/**
 * PROJECT.md §10.1: a dealbreaker that is not met rules the job out; an unclear one asks the user
 * to check first. Other criteria are listed but never change the verdict. `reasons` holds the IDs
 * of the deciding criteria. Null without criteria.
 */
export function criteriaVerdict(
  criteria: { importance: CriterionImportance }[],
  results: CriterionResult[],
): { verdict: Verdict; reasons: string[] } | null {
  if (results.length !== criteria.length) throw new RangeError('Every criterion needs exactly one result');
  if (criteria.length === 0) return null;
  const dealbreakers = results.filter((_, index) => criteria[index]?.importance === 'dealbreaker');
  const failed = dealbreakers.filter((result) => result.status === 'not_met');
  if (failed.length > 0) return { verdict: 'not_a_fit', reasons: failed.map((result) => result.id) };
  const unclear = dealbreakers.filter((result) => result.status === 'unclear');
  if (unclear.length > 0) return { verdict: 'check_first', reasons: unclear.map((result) => result.id) };
  return { verdict: 'fits', reasons: [] };
}

/**
 * PROJECT.md §10.1: the verdict of the eligibility check and the criteria together. A failed
 * condition or dealbreaker rules the job out; otherwise an unknown condition or an unclear
 * dealbreaker asks the user to check first. `reasons` lists the deciding conditions, then the
 * deciding criteria. Null with neither conditions checked nor criteria.
 */
export function fitVerdict(
  eligibility: EligibilityCheck[],
  criteria: { importance: CriterionImportance }[],
  results: CriterionResult[],
): { verdict: Verdict; reasons: string[] } | null {
  const byCriteria = criteriaVerdict(criteria, results);
  if (eligibility.length === 0) return byCriteria;
  const idsWith = (status: EligibilityCheck['status']) =>
    eligibility.filter((check) => check.status === status).map((check) => check.id);
  const reasonsFor = (verdict: Verdict) => (byCriteria?.verdict === verdict ? byCriteria.reasons : []);
  const failed = idsWith('fails');
  if (failed.length > 0 || byCriteria?.verdict === 'not_a_fit') {
    return { verdict: 'not_a_fit', reasons: [...failed, ...reasonsFor('not_a_fit')] };
  }
  const unknown = idsWith('unknown');
  if (unknown.length > 0 || byCriteria?.verdict === 'check_first') {
    return { verdict: 'check_first', reasons: [...unknown, ...reasonsFor('check_first')] };
  }
  return { verdict: 'fits', reasons: [] };
}
