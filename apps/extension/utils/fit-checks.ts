import {
  eligibilityRefs,
  sourceBlockIdsOf,
  type CriterionStatus,
  type EligibilityStatus,
  type RequirementImportance,
  type RequirementMatch,
} from '@sabiobra/job-analyzer';
import type { CriterionImportance, CriterionTopic } from '@sabiobra/contracts';
import type { FitReport } from './check-fit';
import { IMPORTANCE_MARK } from './criterion-importance';
import { CRITERION_TOPICS, topicOf } from './criterion-topics';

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
  /**
   * A criterion not met that cannot rule the job out, said softly: a gap for an important one, no
   * bonus for a nice-to-have (decided 2026-12-19). Its status stays not met.
   */
  soft?: SoftMark;
  sourceBlockIds: string[];
}

export type SoftMark = 'gap' | 'no_bonus';

/** The criteria of one topic as a line of the Fit step; a topic without criteria has no section. */
export interface TopicLine {
  topic: CriterionTopic;
  label: string;
  section: CheckSection | null;
  /** It holds what decides the verdict, so it is shown open. */
  open: boolean;
}

/** One line of the Fit step: what it adds to the verdict, its counts, and its items. */
export interface CheckSection {
  /** The worst status of the items that are not soft. */
  status: CheckStatus;
  /** Set when soft marks are the worst the line has, so it shows them instead of a tick. */
  soft?: SoftMark;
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
  /**
   * The line's mark, soft as the skills never decide the verdict (decided 2026-12-19): a gap when a
   * required skill is missing, no bonus when only preferred ones are, else unclear, else met.
   */
  mark: CheckStatus | SoftMark;
  /** Its counts in the panel's order, as the other lines show them; "not matched" when skipped. */
  summary: string;
  /** The requirements: not met, met, unclear. */
  items: CheckItem[];
  /** The requirements as Required and Nice to have, each in that order; empty when skipped. */
  groups: RequirementGroup[];
}

export interface RequirementGroup {
  label: string;
  hint: string;
  items: CheckItem[];
}

/** The Fit step as one line per check: each null when the run did not have it. */
export interface FitChecks {
  eligibility: CheckSection | null;
  criteria: CheckSection | null;
  skills: SkillsCheck | null;
  /**
   * No Background, so the job's conditions (citizenship, work authorization, relocation…) were not
   * checked against anything: the panel asks for them.
   */
  conditionsNeedBackground: boolean;
  /** The criteria as a line per topic; null without criteria. */
  topics: TopicLine[] | null;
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

/** How a check shows: its status, or the soft kind of a not met that cannot rule the job out. */
export type Mark = CheckStatus | SoftMark;
const markOf = (item: CheckItem): Mark => item.soft ?? item.status;

const SOFT: Partial<Record<CriterionImportance, SoftMark>> = { important: 'gap', nice_to_have: 'no_bonus' };

/** A criterion's mark: not met is a gap when important, no bonus when nice to have. */
export function criterionMark(status: CriterionStatus, importance: CriterionImportance | undefined): Mark {
  const soft = importance === undefined ? undefined : SOFT[importance];
  return status === 'not_met' && soft !== undefined ? soft : CRITERION_STATUS[status];
}

const MATCH_STATUS = { matched: 'met', partial: 'unclear', unknown: 'unclear', not_evidenced: 'not_met' } as const;

/** A requirement's mark: the skills never rule the job out, so a missing one is a gap when required, else no bonus. */
export function requirementMark(status: RequirementMatch['status'], importance: RequirementImportance): Mark {
  if (status !== 'not_evidenced') return MATCH_STATUS[status];
  return importance === 'required' ? 'gap' : 'no_bonus';
}

const softOf = (mark: Mark): SoftMark | undefined => (mark === 'gap' || mark === 'no_bonus' ? mark : undefined);

/**
 * The panel's order of statuses everywhere (decided 2026-12-19): not met, met, unclear, skipped;
 * the soft kinds of not met right after it.
 */
const MARK_ORDER: [Mark, string][] = [
  ['not_met', 'not met'],
  ['gap', 'gap'],
  ['no_bonus', 'nice to have missed'],
  ['met', 'met'],
  ['unclear', 'unclear'],
  ['not_checked', 'not checked'],
];
const MARK_RANK = new Map(MARK_ORDER.map(([mark], index) => [mark, index]));

/** "1 not met · 4 met · 1 unclear", in the panel's order of statuses; "not checked" when nothing was. */
function summary(items: CheckItem[]): string {
  const marks = items.map(markOf);
  if (marks.length > 0 && marks.every((mark) => mark === 'not_checked')) return 'not checked';
  return MARK_ORDER.map(([mark, label]) => [marks.filter((each) => each === mark).length, label] as const)
    .filter(([count]) => count > 0)
    .map(([count, label]) => `${count} ${label}`)
    .join(' · ');
}

/** Not met first, then met, unclear and not checked; the order is kept within a status. */
const byStatus = (items: CheckItem[]) => [...items].sort((a, b) => MARK_RANK.get(markOf(a))! - MARK_RANK.get(markOf(b))!);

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
  return { status: worst(items.map((item) => item.status)), summary: summary(items), items: byStatus(items) };
}

function criteriaItems(report: FitReport): CheckItem[] {
  return report.criteriaResults.map((result, index): CheckItem => {
    const criterion = report.criteria[index];
    const soft = softOf(criterionMark(result.status, criterion?.importance));
    return {
      id: result.id,
      status: CRITERION_STATUS[result.status],
      title: criterion?.title ?? criterion?.text ?? '',
      ...(criterion?.title !== undefined && { full: criterion.text }),
      quote: result.quote,
      detail: result.reason,
      ...(criterion && { tag: IMPORTANCE_MARK[criterion.importance].label }),
      ...(soft !== undefined && { soft }),
      sourceBlockIds: sourceBlockIdsOf(report.extraction, result.sources),
    };
  });
}

/** A line of criteria: only what can rule the job out marks it; soft marks show when nothing worse is there. */
function criteriaLine(items: CheckItem[]): CheckSection {
  const hard = items.filter((item) => item.soft === undefined);
  const status = worst(hard.map((item) => item.status));
  const softest = items.some((item) => item.soft === 'gap') ? 'gap' : items.some((item) => item.soft) ? 'no_bonus' : null;
  return {
    status,
    ...(status === 'met' && softest !== null && { soft: softest }),
    summary: summary(items),
    items: byStatus(items),
  };
}

function criteriaSection(report: FitReport): CheckSection | null {
  return report.criteria.length === 0 ? null : criteriaLine(criteriaItems(report));
}

/**
 * A line per topic, in the panel's order (canvas page "Fit: two sides"): a topic without criteria
 * stays as a quiet line, Other only when a criterion is in it.
 */
function topicLines(report: FitReport, open: boolean, reason: string | undefined): TopicLine[] | null {
  if (report.criteria.length === 0) return null;
  const items = criteriaItems(report);
  const topicAt = (index: number) => {
    const criterion = report.criteria[index];
    return criterion === undefined ? 'other' : topicOf(criterion);
  };
  return CRITERION_TOPICS.flatMap(({ id, label }): TopicLine[] => {
    const own = items.filter((_, index) => topicAt(index) === id);
    if (own.length === 0) return id === 'other' ? [] : [{ topic: id, label, section: null, open: false }];
    return [{ topic: id, label, section: criteriaLine(own), open: open && own.some((item) => item.id === reason) }];
  });
}

const REQUIREMENT_TAG: Record<RequirementImportance, string | undefined> = {
  required: 'Required',
  preferred: 'Nice to have',
  unclear: undefined,
};
/** The requirements' groups; one the job does not rank goes with the nice to have. */
const REQUIREMENT_GROUPS: { label: string; hint: string; tags: (string | undefined)[] }[] = [
  { label: 'Required', hint: 'the job asks for it', tags: ['Required'] },
  { label: 'Nice to have', hint: 'a plus for them', tags: ['Nice to have', undefined] },
];
const IMPORTANCE_ORDER: Record<RequirementImportance, number> = { required: 0, preferred: 1, unclear: 2 };

function skillsCheck(report: FitReport): SkillsCheck | null {
  if (report.matchSkipped) {
    return {
      score: null,
      coverage: 0,
      missing: [],
      skipped: true,
      mark: 'not_checked',
      summary: 'not matched',
      items: [],
      groups: [],
    };
  }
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
    const soft = softOf(requirementMark(match.status, requirement.importance));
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
        ...(soft !== undefined && { soft }),
        sourceBlockIds: requirement.sourceBlockIds,
      },
    ];
  });
  const missing = requirements
    .filter(({ requirement, match }) => requirement.importance === 'required' && match?.status === 'not_evidenced')
    .map(({ requirement }) => requirement.text);
  const count = (test: (item: CheckItem) => boolean) => items.filter(test).length;
  const preferred = count((item) => item.soft === 'no_bonus');
  const unclear = count((item) => item.status === 'unclear');
  const mark: CheckStatus | SoftMark = missing.length > 0 ? 'gap' : preferred > 0 ? 'no_bonus' : unclear > 0 ? 'unclear' : 'met';
  return {
    score: report.score?.score ?? null,
    coverage: report.score?.coverage ?? 0,
    missing,
    skipped: false,
    mark,
    summary: summary(items),
    items: byStatus(items),
    groups: REQUIREMENT_GROUPS.map(({ label, hint, tags }) => ({
      label,
      hint,
      items: byStatus(items.filter((item) => tags.includes(item.tag))),
    })).filter((group) => group.items.length > 0),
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
  return {
    eligibility,
    criteria,
    skills,
    conditionsNeedBackground: report.facts.length === 0,
    topics: topicLines(report, open === 'criteria', reason),
    stop,
    open,
  };
}
