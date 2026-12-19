import type { CriterionImportance } from '@sabiobra/contracts';
import type { RequirementImportance } from '@sabiobra/job-analyzer';
import type { FitReport } from './check-fit';
import type { CheckStatus } from './fit-checks';

/** The Fit ring: how many checks have each status, and one score for them all. */
export interface FitOverall {
  /** 0–100, or null when nothing was checked. */
  score: number | null;
  counts: Record<CheckStatus, number>;
}

/**
 * How much each check weighs in the score: what can rule the job out weighs most, a nice-to-have
 * least, so a missed plus lowers the score only a little (decided 2026-12-19).
 */
const CONDITION_WEIGHT = 3;
const CRITERION_WEIGHT: Record<Exclude<CriterionImportance, 'off'>, number> = {
  dealbreaker: 3,
  important: 2,
  nice_to_have: 1,
};
const REQUIREMENT_WEIGHT: Record<RequirementImportance, number> = { required: 2, preferred: 1, unclear: 1 };

/** What a status gives of its weight; checks not made are left out of the score. */
const VALUE: Record<Exclude<CheckStatus, 'not_checked'>, number> = { met: 1, unclear: 0.5, not_met: 0 };

const ELIGIBILITY_STATUS = { meets: 'met', fails: 'not_met', unknown: 'unclear' } as const;
const MATCH_STATUS = { matched: 'met', partial: 'unclear', unknown: 'unclear', not_evidenced: 'not_met' } as const;

/**
 * Every check of the run (conditions, criteria, requirements) with its status and weight; the
 * requirements count as not checked when matching was skipped.
 */
function weighedChecks(report: FitReport): { status: CheckStatus; weight: number }[] {
  // Conditions are checked only with Background facts, as the Fit step shows them.
  const conditions =
    report.facts.length === 0
      ? []
      : report.eligibility.map((check) => ({ status: ELIGIBILITY_STATUS[check.status], weight: CONDITION_WEIGHT }));
  const criteria = report.criteriaResults.map((result, index) => {
    const importance = report.criteria[index]?.importance;
    return {
      status: result.status,
      weight: importance === undefined || importance === 'off' ? 0 : CRITERION_WEIGHT[importance],
    };
  });
  const { requirements } = report.extraction;
  const skills = report.matchSkipped
    ? requirements.map((requirement) => ({
        status: 'not_checked' as const,
        weight: REQUIREMENT_WEIGHT[requirement.importance],
      }))
    : (report.matches ?? []).flatMap((match, index) => {
        const requirement = requirements[index];
        return requirement === undefined
          ? []
          : [{ status: MATCH_STATUS[match.status], weight: REQUIREMENT_WEIGHT[requirement.importance] }];
      });
  return [...conditions, ...criteria, ...skills];
}

export function fitOverall(report: FitReport): FitOverall {
  const checks = weighedChecks(report);
  const counts: Record<CheckStatus, number> = { not_met: 0, met: 0, unclear: 0, not_checked: 0 };
  let total = 0;
  let gained = 0;
  for (const { status, weight } of checks) {
    counts[status] += 1;
    if (status === 'not_checked') continue;
    total += weight;
    gained += weight * VALUE[status];
  }
  return { score: total === 0 ? null : Math.round((100 * gained) / total), counts };
}
