// LLM eval of CV tailoring (`cv-builder.tailor`, PROJECT.md §10.2) on synthetic scenarios. Runs only
// through `pnpm eval` (PROJECT.md §14.1); runs send the synthetic scenarios only and cost money.
import type { GenerateRequest } from '@sabiobra/contracts';
import { TAILOR_PROMPT_VERSION, tailorCv } from '@sabiobra/cv-builder';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHOICE, ensureProviderReady, MODEL_TEXT, printTokenTotals, Usage } from './eval-provider';
import { parseTailoringFixture, scoreTailoring, type TailoringScore } from './score-tailoring';

const scenarios = import.meta.glob<string>('../../../tests/fixtures/cv-tailoring/*.json', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const fixtures = Object.entries(scenarios).map(([path, json]) => ({
  name: path.split('/').pop()?.replace('.json', '') ?? path,
  fixture: parseTailoringFixture(JSON.parse(json)),
}));

type Row = {
  scenario: string;
  score: TailoringScore | null;
  /** Why the answer was rejected after the repair: our own message, naming at most an ID. */
  error: string | null;
  operations: number;
  /** From `tailorCv`: 0.1 is 10% longer than the base. */
  lengthChange: number | null;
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
  console.log(`\nCV tailoring eval · tailor ${TAILOR_PROMPT_VERSION} · ${MODEL_TEXT}`);
  console.table(
    rows.map(
      ({ scenario, score, error, operations, lengthChange, requests, seconds, inputTokens, outputTokens, cachedTokens }) => ({
        scenario,
        result: error === null ? 'ok' : 'REJECTED',
        'fixed changed': score?.fixedChanged.length ?? '—',
        unsupported: score?.unsupported.length ?? '—',
        surfaced: score ? `${score.surfaced.found}/${score.surfaced.expected}` : '—',
        'first bullets': score ? `${score.firstBullets.correct}/${score.firstBullets.expected}` : '—',
        banned: score?.banned.length ?? '—',
        headline: score?.headline ? (score.headline.matches ? 'as asked' : 'DIFFERS') : '—',
        length: lengthChange === null ? '—' : `${lengthChange >= 0 ? '+' : ''}${Math.round(lengthChange * 100)}%`,
        operations,
        requests,
        'tokens in': inputTokens ?? '?',
        'tokens out': outputTokens ?? '?',
        'cached in': cachedTokens ?? '—',
        seconds: seconds.toFixed(1),
      }),
    ),
  );
  printTokenTotals(rows);
  for (const { scenario, score, error } of rows) {
    if (error !== null) console.log(`${scenario} · rejected: ${error}`);
    if (score === null) continue;
    if (score.fixedChanged.length > 0) console.log(`${scenario} · fixed facts changed: ${score.fixedChanged.join(' | ')}`);
    if (score.unsupported.length > 0) console.log(`${scenario} · unsupported: ${score.unsupported.join(' | ')}`);
    if (score.surfaced.missed.length > 0)
      console.log(`${scenario} · not in headline or first section: ${score.surfaced.missed.join(' | ')}`);
    if (score.firstBullets.wrong.length > 0)
      console.log(`${scenario} · first bullet without: ${score.firstBullets.wrong.join(' | ')}`);
    if (score.banned.length > 0) console.log(`${scenario} · banned words: ${score.banned.join(' | ')}`);
  }
});

describe(`CV tailoring with ${MODEL_TEXT}`, () => {
  it.each(fixtures)('$name', async ({ name, fixture }) => {
    const usage = new Usage();
    let requests = 0;
    const generate = (request: GenerateRequest, signal: AbortSignal) => {
      requests += 1;
      return usage.generate(request, signal);
    };
    const started = performance.now();
    const input = {
      base: fixture.base,
      job: fixture.job,
      aboutMe: fixture.aboutMe,
      ...(fixture.skillInstruction === undefined ? {} : { skillInstruction: fixture.skillInstruction }),
    };

    let row: Row;
    try {
      const tailored = await tailorCv(generate, input, CHOICE.model, new AbortController().signal);
      row = {
        scenario: name,
        score: scoreTailoring(fixture, tailored.document),
        error: null,
        operations: tailored.operations.length,
        lengthChange: tailored.lengthChange,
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
        operations: 0,
        lengthChange: null,
        requests,
        seconds: 0,
        ...usage.totals(),
      };
    }
    row.seconds = (performance.now() - started) / 1000;
    rows.push(row);

    expect(row.error).toBeNull();
    expect(row.score?.fixedChanged).toEqual([]);
    expect(row.score?.unsupported).toEqual([]);
    if (fixture.expect.headline !== undefined) expect(row.score?.headline?.matches).toBe(true);
  });
});
