// The model of an LLM eval run, from the environment of the one-off `eval` container (PROJECT.md
// §14.1): the Claude API with claude-haiku-5-5 by default, or an OpenAI-compatible API to compare
// cheaper models (ADR 0004).
import { modelChoiceSchema, providerSettingsSchema, type GenerateRequest, type GenerateResult } from '@sabiobra/contracts';
import { AnthropicProvider, generateFor, OpenAICompatibleProvider, type Providers } from '@sabiobra/llm';

// Node types are not part of this workspace; the eval runs only under Node.
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
// Compose passes unset variables as empty strings.
const setting = (name: string) => (env[name] === '' ? undefined : env[name]);

export const CHOICE = modelChoiceSchema.parse({
  provider: setting('SABIOBRA_EVAL_PROVIDER') ?? 'anthropic',
  model: setting('SABIOBRA_EVAL_MODEL') ?? 'claude-haiku-5-5',
  ...(setting('SABIOBRA_EVAL_EFFORT') === undefined ? {} : { effort: setting('SABIOBRA_EVAL_EFFORT') }),
});
export const MODEL_TEXT = `${CHOICE.provider} · ${CHOICE.model}${CHOICE.effort ? ` · effort ${CHOICE.effort}` : ''}`;

const KEY_VARIABLES =
  CHOICE.provider === 'anthropic' ? ['ANTHROPIC_API_KEY'] : ['SABIOBRA_EVAL_BASE_URL', 'SABIOBRA_EVAL_API_KEY'];

let providers: Providers | null = null;

/** Builds the provider from this run's environment; keys are never printed. */
export async function ensureProviderReady(): Promise<void> {
  const missing = KEY_VARIABLES.filter((name) => setting(name) === undefined);
  if (missing.length > 0) throw new Error(`Set ${missing.join(' and ')} for an eval on ${CHOICE.provider}.`);
  const settings = providerSettingsSchema.parse(
    CHOICE.provider === 'anthropic'
      ? { anthropic: { apiKey: setting('ANTHROPIC_API_KEY') } }
      : { openaiCompatible: { baseUrl: setting('SABIOBRA_EVAL_BASE_URL'), apiKey: setting('SABIOBRA_EVAL_API_KEY') } },
  );
  providers = {
    ...(settings.anthropic && { anthropic: new AnthropicProvider({ apiKey: settings.anthropic.apiKey }) }),
    ...(settings.openaiCompatible && {
      openaiCompatible: new OpenAICompatibleProvider({ ...settings.openaiCompatible, fetch: (url, init) => fetch(url, init) }),
    }),
  };
}

function generate(request: GenerateRequest, signal: AbortSignal): Promise<GenerateResult> {
  if (providers === null) throw new Error('Call ensureProviderReady before the eval runs.');
  return generateFor(CHOICE, providers)(request, signal);
}

/** Token counts of the requests of one unit of work; a repair attempt counts too. */
export class Usage {
  private readonly input: (number | null)[] = [];
  private readonly output: (number | null)[] = [];
  private readonly cached: (number | null)[] = [];

  readonly generate = async (request: GenerateRequest, signal: AbortSignal): Promise<GenerateResult> => {
    const result = await generate(request, signal);
    this.input.push(result.usage.promptTokens);
    this.output.push(result.usage.outputTokens);
    this.cached.push(result.usage.cacheReadTokens ?? null);
    return result;
  };

  totals(): { inputTokens: number | null; outputTokens: number | null; cachedTokens: number | null } {
    return { inputTokens: sum(this.input), outputTokens: sum(this.output), cachedTokens: sum(this.cached) };
  }
}

const sum = (values: (number | null)[]) =>
  values.some((value) => value === null) ? null : values.reduce<number>((total, value) => total + (value ?? 0), 0);

export function printTokenTotals(
  rows: { inputTokens: number | null; outputTokens: number | null; cachedTokens: number | null }[],
): void {
  const inputTokens = sum(rows.map((row) => row.inputTokens));
  const outputTokens = sum(rows.map((row) => row.outputTokens));
  const cachedTokens = sum(rows.map((row) => row.cachedTokens));
  console.log(
    `Total tokens: ${inputTokens ?? '?'} in (${cachedTokens ?? 'none reported'} of them from the cache), ${outputTokens ?? '?'} out`,
  );
}
