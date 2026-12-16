// @vitest-environment jsdom
// LLM eval of job extraction on the synthetic fixtures. Runs only through `pnpm eval` in the one-off
// `eval` container (PROJECT.md §14.1) against the chosen provider (ADR 0004). Runs send the synthetic
// fixtures only and cost money.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { capturePage, DEFAULT_CAPTURE_LIMITS } from '@sabiobra/browser-tools';
import { EXTRACT_PROMPT_VERSION, extractJob } from '@sabiobra/job-analyzer';
import { CHOICE, ensureProviderReady, MODEL_TEXT, printTokenTotals, Usage } from './eval-provider';
import { parseExpected, scoreExtraction, type ExtractionScore } from './score-extraction';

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

beforeAll(ensureProviderReady);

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
      eligibility: `${row.eligibility.found}/${row.eligibility.expected}${row.eligibility.unexpected > 0 ? ` +${row.eligibility.unexpected} unexpected` : ''}`,
      'tokens in': row.inputTokens ?? '?',
      'tokens out': row.outputTokens ?? '?',
      'cached in': row.cachedTokens ?? '—',
      seconds: row.seconds.toFixed(1),
    })),
  );
  printTokenTotals(rows);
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
    const usage = new Usage();

    const extraction = await extractJob(usage.generate, capture, CHOICE.model, new AbortController().signal);

    rows.push({
      fixture: name,
      seconds: (performance.now() - started) / 1000,
      ...usage.totals(),
      ...scoreExtraction(capture, extraction, expected),
    });
    expect(extraction).toBeDefined();
  });
});
