import { eligibilityRefs, type CriterionStatus, type EligibilityStatus, type MatchStatus } from '@sabiobra/job-analyzer';
import type { FitReport } from './check-fit';

export interface CriterionLine {
  criterion: string;
  /** The job's own words that decide the status, checked against the job; empty when there are none. */
  quote: string;
  /** The model's short reason, naming what exactly the job states. */
  reason: string;
  dealbreaker: boolean;
}

/** The `criterion` of a line about an eligibility condition; its reason names About me facts, not model text. */
export const ELIGIBILITY_LINE = 'Eligibility condition';

/** The few lines a user needs to decide at a glance; everything else stays in the details. */
export interface FitSummary {
  notMet: CriterionLine[];
  missingRequired: string[];
  /** Unclear dealbreakers and important criteria; unclear nice-to-haves are only in the details. */
  unclear: CriterionLine[];
  met: string[];
}

export function fitSummary(report: FitReport): FitSummary {
  const criteriaWith = (status: CriterionStatus) =>
    report.criteriaResults
      .map((result, index) => ({ result, criterion: report.criteria[index] }))
      .filter(({ result, criterion }) => result.status === status && criterion !== undefined)
      .map(({ result, criterion }) => ({
        criterion: criterion?.text ?? '',
        quote: result.quote,
        reason: result.reason,
        dealbreaker: criterion?.importance === 'dealbreaker',
        importance: criterion?.importance,
      }));
  const line = ({ criterion, quote, reason, dealbreaker }: CriterionLine): CriterionLine => ({
    criterion,
    quote,
    reason,
    dealbreaker,
  });
  const conditions = new Map(eligibilityRefs(report.extraction).map((ref) => [ref.id, ref]));
  const factTexts = new Map(report.facts.map((fact) => [fact.id, fact.text]));
  // Where the job hires is the posting's to say: when it is silent, only the recruiter can tell.
  const unknownReason = (kind: string | undefined) =>
    kind === 'location' || kind === 'hiring_location'
      ? 'The posting does not say whether it hires where you live; ask the recruiter'
      : 'Your background does not show it';
  // Conditions decide the verdict before any criterion, so they come first.
  const conditionsWith = (status: EligibilityStatus): CriterionLine[] =>
    report.eligibility
      .filter((check) => check.status === status)
      .map((check) => ({
        criterion: ELIGIBILITY_LINE,
        quote: conditions.get(check.id)?.text ?? '',
        reason:
          check.factIds.length === 0
            ? unknownReason(conditions.get(check.id)?.kind)
            : `Background: ${check.factIds.map((id) => factTexts.get(id) ?? '').join(' · ')}`,
        dealbreaker: true,
      }));
  const dealbreakersFirst = (a: CriterionLine, b: CriterionLine) => Number(b.dealbreaker) - Number(a.dealbreaker);

  const requiredWith = (status: MatchStatus) =>
    report.matches === null
      ? []
      : report.extraction.requirements
          .filter((requirement, index) => requirement.importance === 'required' && report.matches?.[index]?.status === status)
          .map((requirement) => requirement.text);

  return {
    notMet: [...conditionsWith('fails'), ...criteriaWith('not_met').map(line).sort(dealbreakersFirst)],
    missingRequired: requiredWith('not_evidenced'),
    unclear: [
      ...conditionsWith('unknown'),
      ...criteriaWith('unclear')
        .filter((item) => item.importance !== 'nice_to_have')
        .map(line)
        .sort(dealbreakersFirst),
    ],
    met: [...conditionsWith('meets').map((item) => item.quote), ...criteriaWith('met').map((item) => item.criterion)],
  };
}

export interface CheckPoint {
  tone: 'not_a_fit' | 'check_first';
  title: string;
  detail: string;
}

/**
 * The few points under the verdict: what rules the job out, then what to check before applying.
 * A condition is titled by the job's words, a criterion by its text; the job's own words come
 * before the model's reason, since they were checked against the job.
 */
export function checkPoints(summary: FitSummary): CheckPoint[] {
  const point =
    (tone: CheckPoint['tone']) =>
    (line: CriterionLine): CheckPoint =>
      line.criterion === ELIGIBILITY_LINE && line.quote !== ''
        ? { tone, title: `“${line.quote}”`, detail: line.reason }
        : { tone, title: line.criterion, detail: line.quote !== '' ? `“${line.quote}”` : line.reason };
  return [
    ...summary.notMet.map(point('not_a_fit')),
    ...(summary.missingRequired.length > 0
      ? [{ tone: 'not_a_fit' as const, title: 'Missing skills', detail: summary.missingRequired.join('; ') }]
      : []),
    ...summary.unclear.map(point('check_first')),
  ];
}
