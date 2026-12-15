import type { ModelChoice } from '@sabiobra/contracts';
import { claudePrice } from './usage';

// Job Analyzer steps are short structured answers. In the evals (docs/adr/0002-cloud-providers.md)
// Claude Haiku 5.5 read every fixture posting in full and gave every fit verdict right; larger
// models were not measured to do better.
const RECOMMENDED_MODEL = 'claude-haiku-5-5';

/** Claude models offered as suggestions, cheapest and recommended first. */
export const CLAUDE_MODEL_SUGGESTIONS = [
  { model: 'claude-haiku-5-5', label: 'Recommended · cheapest' },
  { model: 'claude-sonnet-5-5', label: '20× the price of Haiku' },
  { model: 'claude-opus-5-5', label: '40× the price of Haiku' },
] as const;

export interface ModelAdvice {
  tone: 'recommended' | 'costly';
  text: string;
}

/** What to tell the user about the chosen model; empty when its price is not known. */
export function modelAdvice(choice: ModelChoice): ModelAdvice[] {
  if (choice.provider !== 'anthropic') return [];
  const price = claudePrice(choice.model);
  const base = claudePrice(RECOMMENDED_MODEL);
  if (price === undefined || base === undefined) return [];
  if (choice.model === RECOMMENDED_MODEL) {
    return [{ tone: 'recommended', text: 'Recommended: the cheapest Claude model, measured on job analysis.' }];
  }
  const ratio = Math.round(price.input / base.input);
  return [
    {
      tone: 'costly',
      text: `${choice.model} is about ${ratio}× the price of ${RECOMMENDED_MODEL}, and it did not measure better on job analysis. ${RECOMMENDED_MODEL} is recommended.`,
    },
  ];
}
