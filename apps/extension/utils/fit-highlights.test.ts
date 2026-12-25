import { describe, expect, it } from 'vitest';
import type { CheckItem, CheckSection, CheckStatus, FitChecks, SkillsCheck, SoftMark } from './fit-checks';
import { fitHighlights } from './fit-highlights';

const item = (id: string, status: CheckStatus, extra: Partial<CheckItem> = {}): CheckItem => ({
  id,
  status,
  title: id,
  quote: '',
  detail: '',
  sourceBlockIds: [],
  ...extra,
});
const soft = (id: string, mark: SoftMark) => item(id, 'not_met', { soft: mark });

const section = (items: CheckItem[]): CheckSection => ({ status: 'met', summary: '', items });

function checks(parts: {
  eligibility?: CheckItem[];
  dealbreaker?: CheckItem[];
  important?: CheckItem[];
  nice?: CheckItem[];
  skills?: CheckItem[];
  stop?: CheckItem;
}): FitChecks {
  const groups = [
    { level: 'dealbreaker' as const, label: 'Dealbreaker', items: parts.dealbreaker ?? [] },
    { level: 'important' as const, label: 'Important', items: parts.important ?? [] },
    { level: 'nice_to_have' as const, label: 'Nice to have', items: parts.nice ?? [] },
  ].filter((group) => group.items.length > 0);
  const skills: SkillsCheck | null =
    parts.skills === undefined
      ? null
      : { score: 60, coverage: 1, missing: [], skipped: false, mark: 'met', summary: '', items: parts.skills };
  return {
    eligibility: parts.eligibility === undefined ? null : section(parts.eligibility),
    criteria: groups.length === 0 ? null : { ...section(groups.flatMap((group) => group.items)), groups },
    skills,
    stop: parts.stop === undefined ? null : { reason: parts.stop, after: null },
    open: null,
  };
}

const ids = (report: FitChecks) => fitHighlights(report).map((highlight) => highlight.item.id);

describe('fitHighlights', () => {
  it('names what rules the job out, then one strength', () => {
    const reason = item('c1', 'not_met');
    const report = checks({
      eligibility: [reason, item('c2', 'met')],
      dealbreaker: [item('d1', 'not_met'), item('d2', 'met')],
      skills: [item('s1', 'met', { tag: 'Required' })],
      stop: reason,
    });
    expect(fitHighlights(report).map(({ item: { id }, where }) => [id, where])).toEqual([
      ['c1', 'Condition'],
      ['d1', 'Dealbreaker'],
      ['d2', 'Dealbreaker'],
    ]);
  });

  it('picks by weight, at most three concerns and a strength, shown in the panel order of statuses', () => {
    const report = checks({
      dealbreaker: [item('d1', 'unclear'), item('d2', 'met')],
      important: [soft('i1', 'gap'), soft('i2', 'gap')],
      nice: [soft('n1', 'no_bonus')],
      skills: [item('s1', 'not_met', { tag: 'Required' }), item('s2', 'not_met', { tag: 'Preferred' })],
    });
    // Chosen: d1 (dealbreaker unclear), s1 (required missing), i1 (gap), and d2 (a strength).
    expect(ids(report)).toEqual(['s1', 'i1', 'd2', 'd1']);
    expect(fitHighlights(report).find((highlight) => highlight.item.id === 's1')?.where).toBe('Required skill');
  });

  it('gives four concerns when there is no strength', () => {
    const report = checks({
      dealbreaker: [item('d1', 'not_met'), item('d2', 'not_met'), item('d3', 'unclear')],
      skills: [item('s1', 'not_met', { tag: 'Required' }), item('s2', 'not_met', { tag: 'Required' })],
    });
    expect(ids(report)).toEqual(['d1', 'd2', 's1', 'd3']);
  });

  it('fills a fitting job up to three with strengths, then what is unclear', () => {
    const report = checks({
      eligibility: [item('c1', 'met')],
      dealbreaker: [item('d1', 'met')],
      nice: [item('n1', 'unclear')],
      skills: [item('s1', 'met', { tag: 'Required' }), item('s2', 'met', { tag: 'Preferred' })],
    });
    expect(ids(report)).toEqual(['d1', 's1', 'n1']);
  });

  it('shows what there is when the run checked little, and nothing when it checked nothing', () => {
    expect(ids(checks({ eligibility: [item('c1', 'met')] }))).toEqual(['c1']);
    expect(ids(checks({}))).toEqual([]);
    expect(ids(checks({ dealbreaker: [item('d1', 'not_checked')] }))).toEqual([]);
  });

  it('always gives two to four distinct items of the report, or all there are', () => {
    const statuses: (CheckStatus | SoftMark)[] = ['met', 'not_met', 'unclear', 'not_checked', 'gap', 'no_bonus'];
    const make = (prefix: string, codes: number[], softAllowed: boolean) =>
      codes.map((code, index) => {
        const mark = statuses[code % (softAllowed ? 6 : 4)] as CheckStatus | SoftMark;
        return mark === 'gap' || mark === 'no_bonus' ? soft(`${prefix}${index}`, mark) : item(`${prefix}${index}`, mark);
      });
    let seed = 7;
    const next = () => {
      seed = (seed * 1103515245 + 12345) % 2 ** 31;
      return seed;
    };
    for (let run = 0; run < 500; run += 1) {
      const codes = (count: number) => Array.from({ length: count }, () => next() % 6);
      const report = checks({
        eligibility: make('c', codes(next() % 3), false),
        dealbreaker: make('d', codes(next() % 4), false),
        important: make('i', codes(next() % 3), true),
        nice: make('n', codes(next() % 3), true),
        skills: make('s', codes(next() % 4), false).map((each, index) => ({
          ...each,
          tag: index % 2 === 0 ? 'Required' : 'Preferred',
        })),
      });
      const all = [
        ...(report.eligibility?.items ?? []),
        ...(report.criteria?.items ?? []),
        ...(report.skills?.items ?? []),
      ].filter((each) => each.status !== 'not_checked');
      const picked = ids(report);
      expect(new Set(picked).size).toBe(picked.length);
      expect(picked.every((id) => all.some((each) => each.id === id))).toBe(true);
      expect(picked.length).toBeLessThanOrEqual(4);
      expect(picked.length).toBeGreaterThanOrEqual(Math.min(2, all.length));
    }
  });
});
