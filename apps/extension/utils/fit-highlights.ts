import type { CheckItem, FitChecks } from './fit-checks';

/** One key point under the verdict, and the check it comes from. */
export interface FitHighlight {
  item: CheckItem;
  section: 'eligibility' | 'criteria' | 'skills';
  /** Where it comes from, in the words of the panel: "Condition", "Dealbreaker", "Required skill". */
  where: string;
}

type Kind = 'condition' | 'dealbreaker' | 'important' | 'nice_to_have' | 'required' | 'preferred';

interface Candidate extends FitHighlight {
  kind: Kind;
}

const MAX = 4;
/** A fitting job with little to say still gets this many, when the report has them. */
const FILL = 3;

/** The panel's order of statuses (decided 2026-12-19), soft kinds of not met right after it. */
const SHOWN_ORDER = ['not_met', 'gap', 'no_bonus', 'met', 'unclear'];

function candidates(checks: FitChecks): Candidate[] {
  const all: Candidate[] = [];
  for (const item of checks.eligibility?.items ?? []) {
    all.push({ item, section: 'eligibility', where: 'Condition', kind: 'condition' });
  }
  for (const group of checks.criteria?.groups ?? []) {
    for (const item of group.items) all.push({ item, section: 'criteria', where: group.label, kind: group.level });
  }
  for (const item of checks.skills?.items ?? []) {
    const required = item.tag === 'Required';
    all.push({
      item,
      section: 'skills',
      where: required ? 'Required skill' : 'Skill',
      kind: required ? 'required' : 'preferred',
    });
  }
  return all.filter(({ item }) => item.status !== 'not_checked');
}

/**
 * Two to four key points of a fit, picked by code from the checks (canvas page "Workspace"):
 * what rules the job out, what to ask before applying, required skills the Background lacks and
 * gaps in important criteria, at most three of them, then one strength; a job with little against
 * it is filled up with strengths and what is unclear. Shown in the panel's order of statuses.
 */
export function fitHighlights(checks: FitChecks): FitHighlight[] {
  const all = candidates(checks);
  const is = (kinds: Kind[], test: (item: CheckItem) => boolean) => (candidate: Candidate) =>
    kinds.includes(candidate.kind) && test(candidate.item);
  const hard = ['condition', 'dealbreaker'] satisfies Kind[];
  const concerns = [
    ...all.filter(({ item }) => item.id === checks.stop?.reason.id),
    ...all.filter(is(hard, (item) => item.status === 'not_met')),
    ...all.filter(is(hard, (item) => item.status === 'unclear')),
    ...all.filter(is(['required'], (item) => item.status === 'not_met')),
    ...all.filter(is(['important'], (item) => item.soft === 'gap')),
  ];
  const strengths = all.filter(is(['dealbreaker', 'required'], (item) => item.status === 'met'));
  const rest = [
    ...all.filter(({ item }) => item.status === 'unclear'),
    ...all.filter(({ item }) => item.status === 'met'),
    ...all,
  ];

  const picked: Candidate[] = [];
  const take = (from: Candidate[], upTo: number) => {
    for (const candidate of from) {
      if (picked.length >= upTo) return;
      if (!picked.includes(candidate)) picked.push(candidate);
    }
  };
  take(concerns, strengths.length > 0 ? MAX - 1 : MAX);
  take(strengths, picked.length + 1);
  take(strengths, FILL);
  take(rest, FILL);

  const rank = (candidate: Candidate) => SHOWN_ORDER.indexOf(candidate.item.soft ?? candidate.item.status);
  return picked
    .map((candidate, index) => ({ candidate, index }))
    .sort((a, b) => rank(a.candidate) - rank(b.candidate) || a.index - b.index)
    .map(({ candidate: { item, section, where } }) => ({ item, section, where }));
}
