// LLM eval of Background's tools (`text-writer.background`): Tidy up and facts from a document, on
// synthetic scenarios. Runs only through `pnpm eval` (PROJECT.md §14.1); runs send the synthetic
// scenarios only and cost money.
import type { GenerateRequest } from '@sabiobra/contracts';
import { EXTRACT_FACTS_PROMPT_VERSION, extractFacts, TIDY_PROMPT_VERSION, tidyBackground } from '@sabiobra/text-writer';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHOICE, ensureProviderReady, MODEL_TEXT, printTokenTotals, Usage } from './eval-provider';
import { type ExtractScore, parseBackgroundFixture, scoreExtract, scoreTidy, type TidyScore } from './score-background';

const scenarios = import.meta.glob<string>('../../../tests/fixtures/background/*.json', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const fixtures = Object.entries(scenarios).map(([path, json]) => ({
  name: path.split('/').pop()?.replace('.json', '') ?? path,
  fixture: parseBackgroundFixture(JSON.parse(json)),
}));

type Row = {
  scenario: string;
  tidy: TidyScore | null;
  extract: ExtractScore | null;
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
  // Counts and labelled terms of the synthetic scenarios only, never model text.
  console.log(`\nBackground eval · tidy ${TIDY_PROMPT_VERSION} · extract ${EXTRACT_FACTS_PROMPT_VERSION} · ${MODEL_TEXT}`);
  console.table(
    rows.map(({ scenario, tidy, extract, error, requests, seconds, inputTokens, outputTokens }) => ({
      scenario,
      result: error === null ? 'ok' : 'REJECTED',
      changes: tidy ? `${tidy.changes}${tidy.overMax ? ' OVER' : ''}` : '—',
      merges: tidy ? `${tidy.merges.found}/${tidy.merges.expected}` : '—',
      touched: tidy?.touched.length ?? '—',
      'changes a fact': tidy?.flagged ?? '—',
      facts: extract ? `${extract.facts}${extract.enough ? '' : ' FEW'}` : '—',
      mentioned: extract ? `${extract.mentioned.found}/${extract.mentioned.expected}` : '—',
      excluded: extract?.excluded.length ?? '—',
      unsupported: extract?.unsupported ?? '—',
      requests,
      'tokens in': inputTokens ?? '?',
      'tokens out': outputTokens ?? '?',
      seconds: seconds.toFixed(1),
    })),
  );
  printTokenTotals(rows);
  for (const { scenario, tidy, extract, error } of rows) {
    if (error !== null) console.log(`${scenario} · rejected: ${error}`);
    for (const { lost, added } of tidy?.flags ?? []) {
      console.log(`${scenario} · changes a fact: drops ${lost.join(', ') || 'nothing'}; adds ${added.join(', ') || 'nothing'}`);
    }
    if (tidy && tidy.touched.length > 0) console.log(`${scenario} · touched: ${tidy.touched.join(' | ')}`);
    if (extract && extract.mentioned.missed.length > 0)
      console.log(`${scenario} · not named: ${extract.mentioned.missed.join(' | ')}`);
    if (extract && extract.excluded.length > 0)
      console.log(`${scenario} · excluded but proposed: ${extract.excluded.join(' | ')}`);
  }
});

describe(`Background with ${MODEL_TEXT}`, () => {
  it.each(fixtures)('$name', async ({ name, fixture }) => {
    const usage = new Usage();
    let requests = 0;
    const generate = (request: GenerateRequest, signal: AbortSignal) => {
      requests += 1;
      return usage.generate(request, signal);
    };
    const started = performance.now();
    const signal = new AbortController().signal;
    const row: Row = { scenario: name, tidy: null, extract: null, error: null, requests: 0, seconds: 0, ...usage.totals() };
    try {
      if (fixture.kind === 'tidy') {
        row.tidy = scoreTidy(fixture, await tidyBackground(generate, fixture.aboutMe, CHOICE.model, signal));
      } else {
        const input = { document: fixture.document, aboutMe: fixture.aboutMe };
        row.extract = scoreExtract(fixture, await extractFacts(generate, input, CHOICE.model, signal));
      }
    } catch (error) {
      if (!(error instanceof Error) || !('code' in error)) throw error;
      row.error = `${String(error.code)}: ${error.message}`;
    }
    Object.assign(row, usage.totals(), { requests, seconds: (performance.now() - started) / 1000 });
    rows.push(row);

    expect(row.error).toBeNull();
    if (row.tidy !== null) {
      expect(row.tidy.touched).toEqual([]);
      expect(row.tidy.overMax).toBe(false);
      expect(row.tidy.merges.found).toBe(row.tidy.merges.expected);
    }
    if (row.extract !== null) {
      expect(row.extract.excluded).toEqual([]);
      expect(row.extract.unsupported).toBe(0);
      expect(row.extract.enough).toBe(true);
    }
  });
});
