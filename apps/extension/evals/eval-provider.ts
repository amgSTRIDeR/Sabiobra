// The model of an LLM eval run, from the environment of the one-off `eval` container (PROJECT.md
// §14.1, ADR 0002): Ollama with qwen3:8b by default, or a cloud provider when chosen.
import { modelChoiceSchema, providerSettingsSchema, type GenerateRequest, type GenerateResult } from '@sabiobra/contracts';
import { AnthropicProvider, generateFor, OllamaProvider, OpenAICompatibleProvider } from '@sabiobra/llm';

// Node types are not part of this workspace; the eval runs only under Node.
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
// Compose passes unset variables as empty strings.
const setting = (name: string) => (env[name] === '' ? undefined : env[name]);

export const CHOICE = modelChoiceSchema.parse({
  provider: setting('SABIOBRA_EVAL_PROVIDER') ?? 'ollama',
  model: setting('SABIOBRA_EVAL_MODEL') ?? 'qwen3:8b',
  ...(setting('SABIOBRA_EVAL_EFFORT') === undefined ? {} : { effort: setting('SABIOBRA_EVAL_EFFORT') }),
});
// Keys come from the environment of this run only; they are never printed.
const SETTINGS = providerSettingsSchema.parse({
  ...(CHOICE.provider === 'anthropic' && { anthropic: { apiKey: setting('ANTHROPIC_API_KEY') } }),
  ...(CHOICE.provider === 'openai-compatible' && {
    openaiCompatible: { baseUrl: setting('SABIOBRA_EVAL_BASE_URL'), apiKey: setting('SABIOBRA_EVAL_API_KEY') },
  }),
});
export const MODEL_TEXT = `${CHOICE.provider} · ${CHOICE.model}${CHOICE.effort ? ` · effort ${CHOICE.effort}` : ''}`;

const fetchFn = (url: string, init: RequestInit) => fetch(url, init);
const ollama = new OllamaProvider(fetchFn);
const generate = generateFor(CHOICE, {
  ollama,
  ...(SETTINGS.anthropic && { anthropic: new AnthropicProvider({ apiKey: SETTINGS.anthropic.apiKey }) }),
  ...(SETTINGS.openaiCompatible && {
    openaiCompatible: new OpenAICompatibleProvider({ ...SETTINGS.openaiCompatible, fetch: fetchFn }),
  }),
});

export async function ensureProviderReady(): Promise<void> {
  if (CHOICE.provider !== 'ollama') return;
  const health = await ollama.health();
  if (health.status !== 'available') throw new Error(`Ollama is not ready: ${health.status}`);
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

export function printTokenTotals(rows: { inputTokens: number | null; outputTokens: number | null; cachedTokens: number | null }[]): void {
  const inputTokens = sum(rows.map((row) => row.inputTokens));
  const outputTokens = sum(rows.map((row) => row.outputTokens));
  const cachedTokens = sum(rows.map((row) => row.cachedTokens));
  console.log(`Total tokens: ${inputTokens ?? '?'} in (${cachedTokens ?? 'none reported'} of them from the cache), ${outputTokens ?? '?'} out`);
}
