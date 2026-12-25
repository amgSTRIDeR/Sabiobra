import { describe, expect, it } from 'vitest';
import type { CheckItem, CheckSection, CheckStatus, FitChecks } from './fit-checks';
import { fitReason } from './fit-reason';

const item = (id: string, status: CheckStatus): CheckItem => ({
  id,
  status,
  title: id,
  quote: '',
  detail: '',
  sourceBlockIds: [],
});
const section = (items: CheckItem[]): CheckSection => ({ status: 'met', summary: '', items });

function checks(parts: { eligibility?: CheckItem[]; dealbreaker?: CheckItem[]; important?: CheckItem[] }): FitChecks {
  const groups = [
    { level: 'dealbreaker' as const, label: 'Dealbreaker', items: parts.dealbreaker ?? [] },
    { level: 'important' as const, label: 'Important', items: parts.important ?? [] },
  ].filter((group) => group.items.length > 0);
  return {
    eligibility: parts.eligibility === undefined ? null : section(parts.eligibility),
    criteria: groups.length === 0 ? null : { ...section(groups.flatMap((group) => group.items)), groups },
    skills: null,
    stop: null,
    open: null,
  };
}

describe('fitReason', () => {
  it('names the failed condition that rules the job out, and how many more decide it', () => {
    const report = checks({ eligibility: [item('e1', 'not_met'), item('e2', 'met')], dealbreaker: [item('c1', 'not_met')] });
    expect(fitReason(report, { verdict: 'not_a_fit', reasons: ['e1', 'c1'] })).toEqual({
      item: report.eligibility?.items[0],
      section: 'eligibility',
      where: 'Condition',
      more: 1,
    });
  });

  it('names the dealbreaker to check before applying', () => {
    const report = checks({ dealbreaker: [item('c1', 'unclear')], important: [item('c2', 'not_met')] });
    expect(fitReason(report, { verdict: 'check_first', reasons: ['c1'] })).toEqual({
      item: report.criteria?.items[0],
      section: 'criteria',
      where: 'Dealbreaker',
      more: 0,
    });
  });

  it('says quietly that all dealbreakers are met when the job fits', () => {
    const report = checks({ dealbreaker: [item('c1', 'met')] });
    expect(fitReason(report, { verdict: 'fits', reasons: [] })).toEqual({ quiet: 'All dealbreakers met.' });
  });

  it('says the conditions are met when the job fits and the skill has no criteria', () => {
    expect(fitReason(checks({ eligibility: [item('e1', 'met')] }), { verdict: 'fits', reasons: [] })).toEqual({
      quiet: 'All conditions met.',
    });
  });

  it('has nothing to say without a verdict', () => {
    expect(fitReason(checks({}), null)).toBeNull();
  });
});
