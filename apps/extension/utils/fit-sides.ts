import type { CriterionImportance } from '@sabiobra/contracts';
import type { RequirementImportance } from '@sabiobra/job-analyzer';
import type { FitReport } from './check-fit';
import { criterionMark, type Mark, requirementMark } from './fit-checks';

export interface SideScore {
  /** 0–100, or null when nothing on this side was checked. */
  score: number | null;
}

/**
 * The two sides of the Fit step, each with its own score (canvas page "Fit: two sides", variant A):
 * whether you can get the job (their conditions and requirements) and whether it suits you (your criteria).
 */
export interface FitSides {
  get: SideScore;
  suit: SideScore;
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

/** What a mark gives of its weight: a gap and a no bonus nothing, as not met; checks not made are left out. */
const VALUE: Record<Exclude<Mark, 'not_checked'>, number> = { met: 1, unclear: 0.5, not_met: 0, gap: 0, no_bonus: 0 };

const ELIGIBILITY_STATUS = { meets: 'met', fails: 'not_met', unknown: 'unclear' } as const;

type Weighed = { status: Mark; weight: number };

/**
 * Every check of the run with its mark and weight, by side; the requirements count as not checked
 * when matching was skipped.
 */
function weighedChecks(report: FitReport): { get: Weighed[]; suit: Weighed[] } {
  // Conditions are checked only with Background facts, as the Fit step shows them.
  const conditions =
    report.facts.length === 0
      ? []
      : report.eligibility.map((check) => ({ status: ELIGIBILITY_STATUS[check.status], weight: CONDITION_WEIGHT }));
  const criteria = report.criteriaResults.map((result, index) => {
    const importance = report.criteria[index]?.importance;
    return {
      status: criterionMark(result.status, importance),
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
          : [
              {
                status: requirementMark(match.status, requirement.importance),
                weight: REQUIREMENT_WEIGHT[requirement.importance],
              },
            ];
      });
  return { get: [...conditions, ...skills], suit: criteria };
}

function scoreOf(checks: Weighed[]): SideScore {
  let total = 0;
  let gained = 0;
  for (const { status, weight } of checks) {
    if (status === 'not_checked') continue;
    total += weight;
    gained += weight * VALUE[status];
  }
  return { score: total === 0 ? null : Math.round((100 * gained) / total) };
}

export function fitSides(report: FitReport): FitSides {
  const { get, suit } = weighedChecks(report);
  return { get: scoreOf(get), suit: scoreOf(suit) };
}
