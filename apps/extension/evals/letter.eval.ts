// LLM eval of cover letters (`text-writer.letter`, PROJECT.md §10.3) on synthetic scenarios. Runs
// only through `pnpm eval` (PROJECT.md §14.1); runs send the synthetic scenarios only and cost money.
import type { GenerateRequest, LetterDocument } from '@sabiobra/contracts';
import { LETTER_PROMPT_VERSION, type LetterBase, letterText, type TextPage, writeLetter } from '@sabiobra/text-writer';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHOICE, ensureProviderReady, MODEL_TEXT, printTokenTotals, Usage } from './eval-provider';
import { type LetterScore, parseLetterFixture, scoreLetter } from './score-letter';

const scenarios = import.meta.glob<string>('../../../tests/fixtures/letters/*.json', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const fixtures = Object.entries(scenarios).map(([path, json]) => ({
  name: path.split('/').pop()?.replace('.json', '') ?? path,
  fixture: parseLetterFixture(JSON.parse(json)),
}));

/** The scenario's sample as a letter read from a PDF: plain lines under a synthetic header. */
function sampleLetter(paragraphs: string[][]): LetterDocument {
  return {
    version: 1,
    header: { name: 'Sample Person', lines: [[{ text: 'sample@example.com' }]] },
    paragraphs: paragraphs.map((lines) => lines.map((text) => [{ text }])),
  };
}
/** What the scenario writes from: a PDF letter's paragraphs, a text sample, or nothing. */
function letterBase(sample: string[][] | string | null): LetterBase {
  const header = { name: 'Sample Person', lines: [] };
  if (sample === null) return { kind: 'none', header };
  return typeof sample === 'string' ? { kind: 'text', text: sample, header } : { kind: 'letter', document: sampleLetter(sample) };
}

/** The scenario's page as captured blocks, each text its own block. */
function evalPage(texts: string[]): TextPage {
  return { title: 'Job posting', blocks: texts.map((text, index) => ({ id: `b${index + 1}`, kind: 'text', text })) };
}

type Row = {
  scenario: string;
  score: LetterScore | null;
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
  console.log(`\nLetter eval · letter ${LETTER_PROMPT_VERSION} · ${MODEL_TEXT}`);
  console.table(
    rows.map(({ scenario, score, error, requests, seconds, inputTokens, outputTokens, cachedTokens }) => ({
      scenario,
      result: error === null ? 'ok' : 'REJECTED',
      words: score ? `${score.words.value}/${score.words.sample ?? '—'}${score.words.ok ? '' : ' OFF'}` : '—',
      mentioned: score ? `${score.mentioned.found}/${score.mentioned.expected}` : '—',
      unsupported: score?.unsupported.length ?? '—',
      'from sample': score?.fromSample.length ?? '—',
      'sign-off': score ? (score.signOff ? 'kept' : 'LOST') : '—',
      banned: score?.banned.length ?? '—',
      placeholders: score ? `${score.placeholders}${score.placeholderOk ? '' : ' MISSING'}` : '—',
      'foreign contacts': score?.foreignContacts.length ?? '—',
      cited: score?.cited ?? '—',
      'from page': score && score.fromPage.expected > 0 ? `${score.fromPage.found}/${score.fromPage.expected}` : '—',
      quotes: score?.quotes ?? '—',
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
    if (score.fromSample.length > 0) console.log(`${scenario} · from the sample: ${score.fromSample.join(' | ')}`);
    if (score.banned.length > 0) console.log(`${scenario} · banned words: ${score.banned.join(' | ')}`);
    if (score.fromPage.missed.length > 0) console.log(`${scenario} · not from the page: ${score.fromPage.missed.join(' | ')}`);
    if (score.foreignContacts.length > 0) console.log(`${scenario} · contacts not in the facts: ${score.foreignContacts.length}`);
  }
});

describe(`Cover letters with ${MODEL_TEXT}`, () => {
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
      base: letterBase(fixture.sample),
      today: '2026-12-17',
      ...(fixture.page === undefined ? {} : { page: evalPage(fixture.page) }),
      ...(fixture.skillInstruction === undefined ? {} : { skillInstruction: fixture.skillInstruction }),
    };

    let row: Row;
    try {
      const written = await writeLetter(generate, input, CHOICE.model, new AbortController().signal);
      row = {
        scenario: name,
        score: scoreLetter(fixture, {
          text: letterText(written.document),
          factCount: written.facts.length,
          quotes: written.pageQuotes.length,
        }),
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
    expect(row.score?.fromSample).toEqual([]);
    expect(row.score?.foreignContacts).toEqual([]);
    expect(row.score?.banned).toEqual([]);
    expect(row.score?.signOff).toBe(true);
    expect(row.score?.words.ok).toBe(true);
    expect(row.score?.placeholderOk).toBe(true);
    expect(row.score?.fromPage.missed).toEqual([]);
  });
});
