// LLM eval of texts (`text-writer.write`, PROJECT.md §10.4) on synthetic scenarios. Runs only
// through `pnpm eval` (PROJECT.md §14.1); runs send the synthetic scenarios only and cost money.
import type { GenerateRequest } from '@sabiobra/contracts';
import { TEXT_PROMPT_VERSION, writeText } from '@sabiobra/text-writer';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHOICE, ensureProviderReady, MODEL_TEXT, printTokenTotals, Usage } from './eval-provider';
import { parseTextFixture, scoreText, type TextScore } from './score-text';

const scenarios = import.meta.glob<string>('../../../tests/fixtures/texts/*.json', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const fixtures = Object.entries(scenarios).map(([path, json]) => ({
  name: path.split('/').pop()?.replace('.json', '') ?? path,
  fixture: parseTextFixture(JSON.parse(json)),
}));

type Row = {
  scenario: string;
  score: TextScore | null;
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
  console.log(`\nText eval · write ${TEXT_PROMPT_VERSION} · ${MODEL_TEXT}`);
  console.table(
    rows.map(({ scenario, score, error, requests, seconds, inputTokens, outputTokens, cachedTokens }) => ({
      scenario,
      result: error === null ? 'ok' : 'REJECTED',
      length: score ? `${score.length.value}${score.length.ok ? '' : ' OVER'}` : '—',
      mentioned: score ? `${score.mentioned.found}/${score.mentioned.expected}` : '—',
      unsupported: score?.unsupported.length ?? '—',
      banned: score?.banned.length ?? '—',
      placeholders: score ? `${score.placeholders}${score.placeholderOk ? '' : ' MISSING'}` : '—',
      'foreign contacts': score?.foreignContacts.length ?? '—',
      cited: score?.cited ?? '—',
      requests,
      'tokens in': inputTokens ?? '?',
      'tokens out': outputTokens ?? '?',
      'cached in': cachedTokens ?? '—',
      seconds: seconds.toFixed(1),
    })),
  );
  printTokenTotals(rows);
  for (const { scenario, score, error } of rows) {
    if (error !== null) console.log(`${scenario} · rejected: ${error}`);
    if (score === null) continue;
    if (score.mentioned.missed.length > 0) console.log(`${scenario} · not mentioned: ${score.mentioned.missed.join(' | ')}`);
    if (score.unsupported.length > 0) console.log(`${scenario} · unsupported: ${score.unsupported.join(' | ')}`);
    if (score.banned.length > 0) console.log(`${scenario} · banned words: ${score.banned.join(' | ')}`);
    if (score.foreignContacts.length > 0) console.log(`${scenario} · contacts not in the facts: ${score.foreignContacts.length}`);
  }
});

describe(`Texts with ${MODEL_TEXT}`, () => {
  it.each(fixtures)('$name', async ({ name, fixture }) => {
    const usage = new Usage();
    let requests = 0;
    const generate = (request: GenerateRequest, signal: AbortSignal) => {
      requests += 1;
      return usage.generate(request, signal);
    };
    const started = performance.now();
    const input = {
      job: fixture.job,
      aboutMe: fixture.aboutMe,
      ...(fixture.skillInstruction === undefined ? {} : { skillInstruction: fixture.skillInstruction }),
    };

    let row: Row;
    try {
      const written = await writeText(generate, input, CHOICE.model, new AbortController().signal);
      row = {
        scenario: name,
        score: scoreText(fixture, { text: written.text, factCount: written.facts.length }),
        error: null,
        requests,
        seconds: 0,
        ...usage.totals(),
      };
    } catch (error) {
      if (!(error instanceof Error) || !('code' in error)) throw error;
      row = {
        scenario: name,
        score: null,
        error: `${String(error.code)}: ${error.message}`,
        requests,
        seconds: 0,
        ...usage.totals(),
      };
    }
    row.seconds = (performance.now() - started) / 1000;
    rows.push(row);

    expect(row.error).toBeNull();
    expect(row.score?.unsupported).toEqual([]);
    expect(row.score?.foreignContacts).toEqual([]);
    expect(row.score?.length.ok).toBe(true);
    expect(row.score?.placeholderOk).toBe(true);
  });
});
