import type { CriterionImportance } from '@sabiobra/contracts';

/** The bar mark of each level in Settings → criteria: one click steps to the next level. */
export const IMPORTANCE_MARK: Record<CriterionImportance, { bars: number; label: string; meaning: string }> = {
  dealbreaker: { bars: 3, label: 'Dealbreaker', meaning: 'not a fit without it' },
  important: { bars: 2, label: 'Important', meaning: 'weighs on the score' },
  nice_to_have: { bars: 1, label: 'Nice to have', meaning: 'a small plus' },
};

const ORDER: CriterionImportance[] = ['dealbreaker', 'important', 'nice_to_have'];

/** One level down, from nice to have back to dealbreaker. */
export function nextImportance(importance: CriterionImportance): CriterionImportance {
  return ORDER[(ORDER.indexOf(importance) + 1) % ORDER.length]!;
}
