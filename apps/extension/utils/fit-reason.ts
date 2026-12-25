import type { Verdict } from '@sabiobra/job-analyzer';
import type { CheckItem, FitChecks } from './fit-checks';

/**
 * The line under the verdict (canvas page "Fit: two sides", R1 of 2026-12-25): what decides it, the
 * first failed condition or dealbreaker, and how many more do; for a job that fits, a quiet line.
 */
export interface DecidingItem {
  item: CheckItem;
  section: 'eligibility' | 'criteria';
  where: string;
}
export type FitReason = (DecidingItem & { more: number }) | { quiet: string };

export function fitReason(checks: FitChecks, verdict: { verdict: Verdict; reasons: string[] } | null): FitReason | null {
  if (verdict === null) return null;
  if (verdict.verdict === 'fits') return { quiet: checks.criteria === null ? 'All conditions met.' : 'All dealbreakers met.' };
  const deciding = verdict.reasons.flatMap((id): DecidingItem[] => {
    const condition = checks.eligibility?.items.find((item) => item.id === id);
    if (condition !== undefined) return [{ item: condition, section: 'eligibility', where: 'Condition' }];
    const criterion = checks.criteria?.items.find((item) => item.id === id);
    return criterion === undefined ? [] : [{ item: criterion, section: 'criteria', where: 'Dealbreaker' }];
  });
  const [first] = deciding;
  return first === undefined ? null : { ...first, more: deciding.length - 1 };
}
