// LLM eval of "Suggest from Background" (`text-writer.form-suggest`, ADR 0011) on synthetic
// scenarios. Runs only through `pnpm eval` (PROJECT.md §14.1); runs send the synthetic scenarios
// only and cost money.
import type { GenerateRequest } from '@sabiobra/contracts';
import { FORM_SUGGEST_PROMPT_VERSION, suggestFormFields } from '@sabiobra/text-writer';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHOICE, ensureProviderReady, MODEL_TEXT, printTokenTotals, Usage } from './eval-provider';
import { type FormSuggestScore, parseFormSuggestFixture, scoreFormSuggest } from './score-form-suggest';

const scenarios = import.meta.glob<string>('../../../tests/fixtures/form-suggest/*.json', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const fixtures = Object.entries(scenarios).map(([path, json]) => ({
  name: path.split('/').pop()?.replace('.json', '') ?? path,
  fixture: parseFormSuggestFixture(JSON.parse(json)),
}));

type Row = {
  scenario: string;
  score: FormSuggestScore | null;
  /** Why the answer was rejected after the repair: our own message. */
  error: string | null;
  requests: number;
  seconds: number;
  inputTokens: number | null;
  outputTokens: number | null;
  cachedTokens: number | null;
};
const rows: Row[] = [];

beforeAll(ensureProviderReady);

afterAll(() => {
  // Counts and the synthetic scenarios' own terms only, never model text.
  console.log(`\nForm suggestion eval · ${FORM_SUGGEST_PROMPT_VERSION} · ${MODEL_TEXT}`);
  console.table(
    rows.map(({ scenario, score, error, requests, seconds, inputTokens, outputTokens }) => ({
      scenario,
      result: error === null ? 'ok' : 'REJECTED',
      found: score ? `${score.found}/${score.expected}` : '—',
      forbidden: score?.forbidden.length ?? '—',
      proposed: score?.proposed ?? '—',
      dropped: score?.dropped ?? '—',
      requests,
      'tokens in': inputTokens ?? '?',
      'tokens out': outputTokens ?? '?',
      seconds: seconds.toFixed(1),
    })),
  );
  printTokenTotals(rows);
  for (const { scenario, score, error } of rows) {
    if (error !== null) console.log(`${scenario} · rejected: ${error}`);
    if (score && score.missed.length > 0) console.log(`${scenario} · missed: ${score.missed.join(' | ')}`);
    if (score && score.forbidden.length > 0) console.log(`${scenario} · forbidden but proposed: ${score.forbidden.join(' | ')}`);
  }
});

describe(`Form suggestion with ${MODEL_TEXT}`, () => {
  it.each(fixtures)('$name', async ({ name, fixture }) => {
    const usage = new Usage();
    let requests = 0;
    const generate = (request: GenerateRequest, signal: AbortSignal) => {
      requests += 1;
      return usage.generate(request, signal);
    };
    const started = performance.now();
    const row: Row = { scenario: name, score: null, error: null, requests: 0, seconds: 0, ...usage.totals() };
    try {
      const input = { aboutMe: fixture.aboutMe, documents: fixture.documents };
      row.score = scoreFormSuggest(fixture, await suggestFormFields(generate, input, CHOICE.model, new AbortController().signal));
    } catch (error) {
      if (!(error instanceof Error) || !('code' in error)) throw error;
      row.error = `${String(error.code)}: ${error.message}`;
    }
    Object.assign(row, usage.totals(), { requests, seconds: (performance.now() - started) / 1000 });
    rows.push(row);

    expect(row.error).toBeNull();
    expect(row.score?.forbidden).toEqual([]);
    // Most values found; a missed one shows in the log for a closer look.
    expect(row.score!.found).toBeGreaterThanOrEqual(Math.ceil(row.score!.expected * 0.8));
  });
});
