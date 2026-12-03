// @vitest-environment jsdom
// LLM eval of job extraction on the synthetic fixtures. Runs only through `pnpm eval` in the one-off
// `eval` container on the host network (PROJECT.md §14.1): it reaches Ollama on 127.0.0.1:11434 or,
// when chosen, a cloud provider (ADR 0002). Cloud runs send the synthetic fixtures only and cost money.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { capturePage, DEFAULT_CAPTURE_LIMITS } from '@sabiobra/browser-tools';
import { modelChoiceSchema, providerSettingsSchema, type GenerateRequest } from '@sabiobra/contracts';
import { EXTRACT_PROMPT_VERSION, extractJob } from '@sabiobra/job-analyzer';
import { AnthropicProvider, generateFor, OllamaProvider, OpenAICompatibleProvider } from '@sabiobra/llm';
import { parseExpected, scoreExtraction, type ExtractionScore } from './score-extraction';

// Node types are not part of this workspace; the eval runs only under Node.
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
// Compose passes unset variables as empty strings.
const setting = (name: string) => (env[name] === '' ? undefined : env[name]);

const CHOICE = modelChoiceSchema.parse({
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
const MODEL_TEXT = `${CHOICE.provider} · ${CHOICE.model}${CHOICE.effort ? ` · effort ${CHOICE.effort}` : ''}`;

const pages = import.meta.glob<string>('../../../tests/fixtures/job-postings/*.html', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const labels = import.meta.glob<string>('../../../tests/fixtures/job-postings/*.expected.json', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const fixtures = Object.entries(pages).map(([path, html]) => {
  const name = path.split('/').pop()?.replace('.html', '') ?? path;
  const label = labels[path.replace('.html', '.expected.json')];
  if (label === undefined) throw new Error(`Fixture ${name} has no expected.json`);
  return { name, html, expected: parseExpected(JSON.parse(label)) };
});

const fetchFn = (url: string, init: RequestInit) => fetch(url, init);
const ollama = new OllamaProvider(fetchFn);
const generate = generateFor(CHOICE, {
  ollama,
  ...(SETTINGS.anthropic && { anthropic: new AnthropicProvider({ apiKey: SETTINGS.anthropic.apiKey }) }),
  ...(SETTINGS.openaiCompatible && {
    openaiCompatible: new OpenAICompatibleProvider({ ...SETTINGS.openaiCompatible, fetch: fetchFn }),
  }),
});

type Row = ExtractionScore & {
  fixture: string;
  seconds: number;
  inputTokens: number | null;
  outputTokens: number | null;
  /** Input tokens read from the provider's prompt cache; null where it does not report them. */
  cachedTokens: number | null;
};
const rows: Row[] = [];

/** Replaces the test window's document with the fixture, keeping the window for getComputedStyle. */
function loadPage(html: string): void {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  document.replaceChild(document.adoptNode(parsed.documentElement), document.documentElement);
}

const sum = (values: (number | null)[]) =>
  values.some((value) => value === null) ? null : values.reduce<number>((total, value) => total + (value ?? 0), 0);

beforeAll(async () => {
  if (CHOICE.provider !== 'ollama') return;
  const health = await ollama.health();
  if (health.status !== 'available') throw new Error(`Ollama is not ready: ${health.status}`);
});

afterAll(() => {
  // Counts only: no page text or model output leaves the run.
  console.log(`\nExtraction eval · prompt ${EXTRACT_PROMPT_VERSION} · ${MODEL_TEXT}`);
  console.table(
    rows.map((row) => ({
      fixture: row.fixture,
      title: row.titleCorrect ? 'ok' : 'WRONG',
      requirements: `${row.requirements.found}/${row.requirements.expected}`,
      importance: `${row.requirements.importanceCorrect}/${row.requirements.found}`,
      'not requirements': row.notRequirementsExtracted,
      unexpected: row.unexpectedRequirements,
      eligibility: `${row.eligibility.found}/${row.eligibility.expected}`,
      'tokens in': row.inputTokens ?? '?',
      'tokens out': row.outputTokens ?? '?',
      'cached in': row.cachedTokens ?? '—',
      seconds: row.seconds.toFixed(1),
    })),
  );
  const inputTokens = sum(rows.map((row) => row.inputTokens));
  const outputTokens = sum(rows.map((row) => row.outputTokens));
  const cachedTokens = sum(rows.map((row) => row.cachedTokens));
  console.log(`Total tokens: ${inputTokens ?? '?'} in (${cachedTokens ?? 'none reported'} of them from the cache), ${outputTokens ?? '?'} out`);
  // Labelled texts of the synthetic fixtures only.
  for (const row of rows) {
    if (row.missed.length > 0) console.log(`${row.fixture} · missed: ${row.missed.join(' | ')}`);
    if (row.wrongImportance.length > 0) console.log(`${row.fixture} · wrong importance: ${row.wrongImportance.join(' | ')}`);
    if (row.extractedNotRequirements.length > 0) {
      console.log(`${row.fixture} · not requirements: ${row.extractedNotRequirements.join(' | ')}`);
    }
  }
});

describe(`extraction with ${MODEL_TEXT}`, () => {
  it.each(fixtures)('$name', async ({ name, html, expected }) => {
    loadPage(html);
    const capture = capturePage(document, DEFAULT_CAPTURE_LIMITS);
    const started = performance.now();
    // A repair attempt counts too: it is part of what the extraction costs.
    const usage: { input: (number | null)[]; output: (number | null)[]; cached: (number | null)[] } = {
      input: [],
      output: [],
      cached: [],
    };

    const extraction = await extractJob(
      async (request: GenerateRequest, signal: AbortSignal) => {
        const result = await generate(request, signal);
        usage.input.push(result.usage.promptTokens);
        usage.output.push(result.usage.outputTokens);
        usage.cached.push(result.usage.cacheReadTokens ?? null);
        return result;
      },
      capture,
      CHOICE.model,
      new AbortController().signal,
    );

    rows.push({
      fixture: name,
      seconds: (performance.now() - started) / 1000,
      inputTokens: sum(usage.input),
      outputTokens: sum(usage.output),
      cachedTokens: sum(usage.cached),
      ...scoreExtraction(capture, extraction, expected),
    });
    expect(extraction).toBeDefined();
  });
});
