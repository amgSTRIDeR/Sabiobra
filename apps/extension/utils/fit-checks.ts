import {
  eligibilityRefs,
  sourceBlockIdsOf,
  type CriterionStatus,
  type EligibilityStatus,
  type RequirementImportance,
} from '@sabiobra/job-analyzer';
import type { FitReport } from './check-fit';
import { IMPORTANCE_MARK } from './criterion-importance';

export type CheckStatus = 'met' | 'unclear' | 'not_met' | 'not_checked';

/** One condition, criterion or requirement inside its check. */
export interface CheckItem {
  id: string;
  status: CheckStatus;
  /** A condition in the job's words; a criterion by its title, else its text. */
  title: string;
  /** The full text of a criterion named by its title. */
  full?: string;
  /** The job's own words that decide the status, checked against the job; empty when there are none. */
  quote: string;
  /** The model's reason, or the Background facts behind a condition or requirement. */
  detail: string;
  /** How much it weighs: a criterion's level, or whether a requirement is required. */
  tag?: string;
  sourceBlockIds: string[];
}

/** One line of the Fit step: what it adds to the verdict, its counts, and its items. */
export interface CheckSection {
  status: CheckStatus;
  summary: string;
  items: CheckItem[];
}

export interface SkillsCheck {
  /** 0–100, or null when there is too little to score or matching was skipped. */
  score: number | null;
  /** The share of the requirements by weight the score assessed, 0–1. */
  coverage: number;
  /** Required skills the Background does not show. */
  missing: string[];
  /** Matching was skipped because the job is ruled out. */
  skipped: boolean;
  /** The requirements: not met, met, unclear. */
  items: CheckItem[];
}

/** The Fit step as one line per check: each null when the run did not have it. */
export interface FitChecks {
  eligibility: CheckSection | null;
  criteria: CheckSection | null;
  skills: SkillsCheck | null;
  /** What made the job not a fit, and what was not checked after it; null otherwise. */
  stop: FitStop | null;
  /** The check that decides the verdict, shown open; the skills when the job fits. */
  open: 'eligibility' | 'criteria' | 'skills' | null;
}

export interface FitStop {
  reason: CheckItem;
  /** "Not checked after it: 3 criteria and the skills.", or null when nothing was left. */
  after: string | null;
}

const ELIGIBILITY_STATUS: Record<EligibilityStatus, CheckStatus> = { meets: 'met', fails: 'not_met', unknown: 'unclear' };
const CRITERION_STATUS: Record<CriterionStatus, CheckStatus> = {
  met: 'met',
  not_met: 'not_met',
  unclear: 'unclear',
  not_checked: 'not_checked',
};

/** "1 not met · 4 met · 1 unclear", in the panel's order of statuses; "not checked" when nothing was. */
function summary(statuses: CheckStatus[]): string {
  if (statuses.length > 0 && statuses.every((status) => status === 'not_checked')) return 'not checked';
  const order: [CheckStatus, string][] = [
    ['not_met', 'not met'],
    ['met', 'met'],
    ['unclear', 'unclear'],
    ['not_checked', 'not checked'],
  ];
  return order
    .map(([status, label]) => [statuses.filter((each) => each === status).length, label] as const)
    .filter(([count]) => count > 0)
    .map(([count, label]) => `${count} ${label}`)
    .join(' · ');
}

/** The panel's order of statuses everywhere (decided 2026-12-19): not met, met, unclear, skipped. */
const STATUS_ORDER: Record<CheckStatus, number> = { not_met: 0, met: 1, unclear: 2, not_checked: 3 };

/** Not met first, then met, unclear and not checked; the order is kept within a status. */
const byStatus = (items: CheckItem[]) => [...items].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);

/** The worst status of a line. */
function worst(statuses: CheckStatus[]): CheckStatus {
  if (statuses.includes('not_met')) return 'not_met';
  if (statuses.includes('unclear')) return 'unclear';
  if (statuses.length > 0 && statuses.every((status) => status === 'not_checked')) return 'not_checked';
  return 'met';
}

// Where the job hires is the posting's to say: when it is silent, only the recruiter can tell.
const unknownReason = (kind: string | undefined) =>
  kind === 'location' || kind === 'hiring_location'
    ? 'The posting does not say whether it hires where you live; ask the recruiter'
    : 'Your background does not show it';

function eligibilitySection(report: FitReport): CheckSection | null {
  // The check runs only with Background facts; without them there is nothing to show.
  if (report.facts.length === 0) return null;
  if (report.eligibility.length === 0) return { status: 'met', summary: 'none stated', items: [] };
  const conditions = new Map(eligibilityRefs(report.extraction).map((ref) => [ref.id, ref]));
  const factTexts = new Map(report.facts.map((fact) => [fact.id, fact.text]));
  const items = report.eligibility.map(
    (check): CheckItem => ({
      id: check.id,
      status: ELIGIBILITY_STATUS[check.status],
      title: conditions.get(check.id)?.text ?? '',
      quote: '',
      detail:
        check.factIds.length === 0
          ? unknownReason(conditions.get(check.id)?.kind)
          : `Background: ${check.factIds.map((id) => factTexts.get(id) ?? '').join(' · ')}`,
      sourceBlockIds: sourceBlockIdsOf(report.extraction, [check.id]),
    }),
  );
  const statuses = items.map((item) => item.status);
  return { status: worst(statuses), summary: summary(statuses), items: byStatus(items) };
}

function criteriaSection(report: FitReport): CheckSection | null {
  if (report.criteria.length === 0) return null;
  const items = report.criteriaResults.map((result, index): CheckItem => {
    const criterion = report.criteria[index];
    return {
      id: result.id,
      status: CRITERION_STATUS[result.status],
      title: criterion?.title ?? criterion?.text ?? '',
      ...(criterion?.title !== undefined && { full: criterion.text }),
      quote: result.quote,
      detail: result.reason,
      ...(criterion && { tag: IMPORTANCE_MARK[criterion.importance].label }),
      sourceBlockIds: sourceBlockIdsOf(report.extraction, result.sources),
    };
  });
  // The line shows the worst of all; each item's level tells whether it changes the verdict.
  const statuses = items.map((item) => item.status);
  return { status: worst(statuses), summary: summary(statuses), items: byStatus(items) };
}

const MATCH_STATUS = { matched: 'met', partial: 'unclear', unknown: 'unclear', not_evidenced: 'not_met' } as const;
const REQUIREMENT_TAG: Record<RequirementImportance, string | undefined> = {
  required: 'Required',
  preferred: 'Preferred',
  unclear: undefined,
};
const IMPORTANCE_ORDER: Record<RequirementImportance, number> = { required: 0, preferred: 1, unclear: 2 };

function skillsCheck(report: FitReport): SkillsCheck | null {
  if (report.matchSkipped) return { score: null, coverage: 0, missing: [], skipped: true, items: [] };
  const { matches } = report;
  if (matches === null) return null;
  const factTexts = new Map(report.facts.map((fact) => [fact.id, fact.text]));
  const background = (factIds: string[]) => `Background: ${factIds.map((id) => factTexts.get(id) ?? '').join(' · ')}`;
  const requirements = report.extraction.requirements
    .map((requirement, index) => ({ requirement, match: matches[index] }))
    .sort((a, b) => IMPORTANCE_ORDER[a.requirement.importance] - IMPORTANCE_ORDER[b.requirement.importance]);
  const items = requirements.flatMap(({ requirement, match }): CheckItem[] => {
    if (match === undefined) return [];
    const tag = REQUIREMENT_TAG[requirement.importance];
    const detail =
      match.status === 'not_evidenced'
        ? 'Not in your background'
        : match.status === 'unknown'
          ? 'Your background does not tell'
          : match.status === 'partial'
            ? `Partly · ${background(match.factIds)}`
            : background(match.factIds);
    return [
      {
        id: match.id,
        status: MATCH_STATUS[match.status],
        title: requirement.text,
        quote: '',
        detail,
        ...(tag !== undefined && { tag }),
        sourceBlockIds: requirement.sourceBlockIds,
      },
    ];
  });
  const missing = requirements
    .filter(({ requirement, match }) => requirement.importance === 'required' && match?.status === 'not_evidenced')
    .map(({ requirement }) => requirement.text);
  return {
    score: report.score?.score ?? null,
    coverage: report.score?.coverage ?? 0,
    missing,
    skipped: false,
    items: byStatus(items),
  };
}

// The checks stop at the first condition or dealbreaker that rules the job out (PROJECT.md §9).
function notCheckedAfter(criteria: CheckSection | null, skills: SkillsCheck | null): string | null {
  const left = criteria?.items.filter((item) => item.status === 'not_checked').length ?? 0;
  const parts = [
    ...(left > 0 ? [left === 1 ? '1 criterion' : `${left} criteria`] : []),
    ...(skills?.skipped ? ['the skills'] : []),
  ];
  return parts.length === 0 ? null : `Not checked after it: ${parts.join(' and ')}.`;
}

export function fitChecks(report: FitReport): FitChecks {
  const eligibility = eligibilitySection(report);
  const criteria = criteriaSection(report);
  const skills = skillsCheck(report);
  const reason = report.verdict?.reasons[0];
  const open =
    reason !== undefined && eligibility?.items.some((item) => item.id === reason)
      ? 'eligibility'
      : reason !== undefined && criteria?.items.some((item) => item.id === reason)
        ? 'criteria'
        : skills !== null && !skills.skipped
          ? 'skills'
          : null;
  const reasonItem = [...(eligibility?.items ?? []), ...(criteria?.items ?? [])].find((item) => item.id === reason);
  const stop =
    report.verdict?.verdict === 'not_a_fit' && reasonItem !== undefined
      ? { reason: reasonItem, after: notCheckedAfter(criteria, skills) }
      : null;
  return { eligibility, criteria, skills, stop, open };
}
