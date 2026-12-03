import type { CriterionStatus, MatchStatus } from '@sabiobra/job-analyzer';
import type { FitReport } from './check-fit';

export interface CriterionLine {
  criterion: string;
  /** The job's own words that decide the status, checked against the job; empty when there are none. */
  quote: string;
  /** The model's short reason, naming what exactly the job states. */
  reason: string;
  dealbreaker: boolean;
}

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
  const dealbreakersFirst = (a: CriterionLine, b: CriterionLine) => Number(b.dealbreaker) - Number(a.dealbreaker);

  const requiredWith = (status: MatchStatus) =>
    report.matches === null
      ? []
      : report.extraction.requirements
          .filter((requirement, index) => requirement.importance === 'required' && report.matches?.[index]?.status === status)
          .map((requirement) => requirement.text);

  return {
    notMet: criteriaWith('not_met').map(line).sort(dealbreakersFirst),
    missingRequired: requiredWith('not_evidenced'),
    unclear: criteriaWith('unclear')
      .filter((item) => item.importance !== 'nice_to_have')
      .map(line)
      .sort(dealbreakersFirst),
    met: criteriaWith('met').map((item) => item.criterion),
  };
}
