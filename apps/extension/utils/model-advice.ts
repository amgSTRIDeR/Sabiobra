import type { Effort, ModelChoice } from '@sabiobra/contracts';
import { claudePrice } from './usage';

// Job Analyzer steps are short structured answers. In the evals (docs/adr/0002-cloud-providers.md)
// Claude Haiku 5.5 at low effort read every fixture posting in full and gave every fit verdict
// right; larger models and higher effort were not measured to do better.
const RECOMMENDED_MODEL = 'claude-haiku-5-5';
const RECOMMENDED_EFFORT: Effort = 'low';

/** Claude models offered as suggestions, cheapest and recommended first. */
export const CLAUDE_MODEL_SUGGESTIONS = [
  { model: 'claude-haiku-5-5', label: 'Recommended · cheapest' },
  { model: 'claude-sonnet-5-5', label: '20× the price of Haiku' },
  { model: 'claude-opus-5-5', label: '40× the price of Haiku' },
] as const;

/** The effort a Claude model uses when none is sent. */
const DEFAULT_EFFORT: Record<string, Effort> = {
  'claude-haiku-5-5': 'medium',
  'claude-sonnet-5-5': 'high',
  'claude-opus-5-5': 'medium',
};

export interface ModelAdvice {
  tone: 'recommended' | 'note' | 'costly';
  text: string;
}

/** What to tell the user about a cloud model chosen for a Job Analyzer step; empty when nothing is known. */
export function modelAdvice(choice: ModelChoice): ModelAdvice[] {
  if (choice.provider !== 'anthropic') return [];
  const price = claudePrice(choice.model);
  const base = claudePrice(RECOMMENDED_MODEL);
  if (price === undefined || base === undefined) return [];

  const advice: ModelAdvice[] = [];
  if (choice.model !== RECOMMENDED_MODEL) {
    const ratio = Math.round(price.input / base.input);
    advice.push({
      tone: 'costly',
      text: `${choice.model} is about ${ratio}× the price of ${RECOMMENDED_MODEL}, and it did not measure better on this step. ${RECOMMENDED_MODEL} with low effort is recommended.`,
    });
  }
  const effort = choice.effort ?? DEFAULT_EFFORT[choice.model];
  if (choice.effort === undefined && effort !== undefined && effort !== RECOMMENDED_EFFORT) {
    advice.push({
      tone: 'note',
      text: `Without an effort, ${choice.model} uses ${effort}. Low is enough for this step and costs less.`,
    });
  } else if (effort === 'medium' || effort === 'high') {
    advice.push({
      tone: 'costly',
      text: `${effort[0]?.toUpperCase()}${effort.slice(1)} effort lets the model think longer, and thinking is billed as output. Low is enough for this step.`,
    });
  }
  if (advice.length === 0) {
    advice.push({ tone: 'recommended', text: 'Recommended for this step: the cheapest Claude model at low effort.' });
  }
  return advice;
}
