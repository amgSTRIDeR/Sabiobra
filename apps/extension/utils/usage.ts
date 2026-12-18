import type { GenerateRequest, GenerateResult, ModelChoice } from '@sabiobra/contracts';
import type { Generate } from '@sabiobra/job-analyzer';

export type Stage = 'extract' | 'eligibility' | 'criteria' | 'match' | 'tailor' | 'text' | 'letter';

/** Tokens of one stage of a run; a repair attempt counts as a request of its stage. */
export interface StageUsage {
  stage: Stage;
  model: ModelChoice;
  requests: number;
  /** Taken from earlier results in this session, so it cost nothing now. */
  reused: boolean;
  /** All input tokens, cached ones included; null when a provider did not report them. */
  inputTokens: number | null;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  /** Claude thinking and OpenAI reasoning are counted here, as they are billed as output. */
  outputTokens: number | null;
}

const add = (total: number | null, value: number | null) => (total === null || value === null ? null : total + value);

/** Wraps a stage's generate function to count the tokens of its requests. */
export function meter(stage: Stage, model: ModelChoice, generate: Generate) {
  let requests = 0;
  let inputTokens: number | null = 0;
  let outputTokens: number | null = 0;
  let cacheReadTokens = 0;
  let cacheWriteTokens = 0;
  return {
    generate: async (request: GenerateRequest, signal: AbortSignal): Promise<GenerateResult> => {
      const result = await generate(request, signal);
      requests += 1;
      inputTokens = add(inputTokens, result.usage.promptTokens);
      outputTokens = add(outputTokens, result.usage.outputTokens);
      cacheReadTokens += result.usage.cacheReadTokens ?? 0;
      cacheWriteTokens += result.usage.cacheWriteTokens ?? 0;
      return result;
    },
    usage: ({ reused = false } = {}): StageUsage => ({
      stage,
      model,
      requests,
      reused,
      inputTokens,
      cacheReadTokens,
      cacheWriteTokens,
      outputTokens,
    }),
  };
}

/** USD per million tokens; cache writes are for the 5-minute cache. */
interface Price {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

/** List prices of the Claude models offered in Models, as of November 2026. */
export const PRICES_AS_OF = '2026-11';
const CLAUDE_PRICES: Record<string, Price> = {
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 2.5 },
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
};

/** The list price of a Claude model offered in Models; undefined for any other model. */
export function claudePrice(model: string): Price | undefined {
  return CLAUDE_PRICES[model];
}

/** Approximate cost in USD; null when the price or the token counts are unknown. */
export function estimateCostUsd(usage: StageUsage): number | null {
  const price = usage.model.provider === 'anthropic' ? claudePrice(usage.model.model) : undefined;
  if (price === undefined || usage.inputTokens === null || usage.outputTokens === null) return null;
  const uncached = usage.inputTokens - usage.cacheReadTokens - usage.cacheWriteTokens;
  return (
    (uncached * price.input +
      usage.cacheReadTokens * price.cacheRead +
      usage.cacheWriteTokens * price.cacheWrite +
      usage.outputTokens * price.output) /
    1_000_000
  );
}

/** Totals of a run; a token count or cost is null when any stage's is unknown. */
export function usageTotals(stages: StageUsage[]) {
  return {
    inputTokens: stages.reduce<number | null>((total, stage) => add(total, stage.inputTokens), 0),
    cacheReadTokens: stages.reduce((total, stage) => total + stage.cacheReadTokens, 0),
    outputTokens: stages.reduce<number | null>((total, stage) => add(total, stage.outputTokens), 0),
    costUsd: stages.reduce<number | null>((total, stage) => add(total, estimateCostUsd(stage)), 0),
  };
}

/** An approximate cost in USD for the panel: four decimals below a cent. */
export function formatUsd(value: number | null): string {
  if (value === null) return '?';
  if (value === 0) return '$0';
  return `$${value.toFixed(value < 0.01 ? 4 : 2)}`;
}

/**
 * One line on a finished run: how long it took, its approximate cost and its requests; a result
 * reused from earlier in the session shows what its run cost then.
 */
export function runLine(stages: StageUsage[], durationMs: number | null): string {
  const requests = stages.reduce((total, stage) => total + stage.requests, 0);
  const time = durationMs === null ? 'earlier run' : `${(durationMs / 1000).toFixed(1)} s`;
  const cost = usageTotals(stages).costUsd;
  return `${time} · ~${cost === null ? '$?' : formatUsd(cost)} · ${requests} ${requests === 1 ? 'request' : 'requests'}`;
}
