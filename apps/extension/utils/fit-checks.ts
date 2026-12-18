import type { CriterionImportance } from '@sabiobra/contracts';
import { eligibilityRefs, sourceBlockIdsOf, type CriterionStatus, type EligibilityStatus } from '@sabiobra/job-analyzer';
import type { FitReport } from './check-fit';

export type CheckStatus = 'met' | 'unclear' | 'not_met' | 'not_checked';

/** One condition or criterion inside its check. */
export interface CheckItem {
  id: string;
  status: CheckStatus;
  /** A condition in the job's words; a criterion by its title, else its text. */
  title: string;
  /** The full text of a criterion named by its title. */
  full?: string;
  /** The job's own words that decide the status, checked against the job; empty when there are none. */
  quote: string;
  /** The model's reason, or the Background facts behind a condition. */
  detail: string;
  importance?: CriterionImportance;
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
  /** Required skills the Background does not show. */
  missing: string[];
  /** Matching was skipped because the job is ruled out. */
  skipped: boolean;
}

/** The Fit step as one line per check: each null when the run did not have it. */
export interface FitChecks {
  eligibility: CheckSection | null;
  criteria: CheckSection | null;
  skills: SkillsCheck | null;
  /** The check that decides the verdict, shown open; the skills when the job fits. */
  open: 'eligibility' | 'criteria' | 'skills' | null;
}

const ELIGIBILITY_STATUS: Record<EligibilityStatus, CheckStatus> = { meets: 'met', fails: 'not_met', unknown: 'unclear' };
const CRITERION_STATUS: Record<CriterionStatus, CheckStatus> = {
  met: 'met',
  not_met: 'not_met',
  unclear: 'unclear',
  not_checked: 'not_checked',
};

/** "1 not met · 1 unclear · 4 met", worst first; "not checked" when nothing was. */
function summary(statuses: CheckStatus[]): string {
  if (statuses.length > 0 && statuses.every((status) => status === 'not_checked')) return 'not checked';
  const order: [CheckStatus, string][] = [
    ['not_met', 'not met'],
    ['unclear', 'unclear'],
    ['met', 'met'],
    ['not_checked', 'not checked'],
  ];
  return order
    .map(([status, label]) => [statuses.filter((each) => each === status).length, label] as const)
    .filter(([count]) => count > 0)
    .map(([count, label]) => `${count} ${label}`)
    .join(' · ');
}

/** The worst status among those that decide the verdict. */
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
  return { status: worst(statuses), summary: summary(statuses), items };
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
      ...(criterion && { importance: criterion.importance }),
      sourceBlockIds: sourceBlockIdsOf(report.extraction, result.sources),
    };
  });
  // Only dealbreakers change the verdict, so only they colour the line; the counts tell the rest.
  const deciding = items.filter((item) => item.importance === 'dealbreaker').map((item) => item.status);
  const statuses = items.map((item) => item.status);
  const status = statuses.every((each) => each === 'not_checked') ? 'not_checked' : worst(deciding);
  return { status, summary: summary(statuses), items };
}

function skillsCheck(report: FitReport): SkillsCheck | null {
  if (report.matchSkipped) return { score: null, missing: [], skipped: true };
  if (report.matches === null) return null;
  const missing = report.extraction.requirements
    .filter((requirement, index) => requirement.importance === 'required' && report.matches?.[index]?.status === 'not_evidenced')
    .map((requirement) => requirement.text);
  return { score: report.score?.score ?? null, missing, skipped: false };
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
  return { eligibility, criteria, skills, open };
}
