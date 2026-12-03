// @vitest-environment jsdom
// LLM eval of job extraction on the synthetic fixtures. Needs Ollama on 127.0.0.1:11434, so it runs
// only through `pnpm eval` in the one-off `eval` container on the host network (PROJECT.md §14.1).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { capturePage, DEFAULT_CAPTURE_LIMITS } from '@sabiobra/browser-tools';
import { EXTRACT_PROMPT_VERSION, extractJob } from '@sabiobra/job-analyzer';
import { OllamaProvider } from '@sabiobra/llm';
import { parseExpected, scoreExtraction, type ExtractionScore } from './score-extraction';

// Node types are not part of this workspace; the eval runs only under Node.
const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
const MODEL = env.SABIOBRA_EVAL_MODEL ?? 'qwen3:8b';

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

const ollama = new OllamaProvider((url, init) => fetch(url, init));
const rows: (ExtractionScore & { fixture: string; seconds: number })[] = [];

/** Replaces the test window's document with the fixture, keeping the window for getComputedStyle. */
function loadPage(html: string): void {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  document.replaceChild(document.adoptNode(parsed.documentElement), document.documentElement);
}

beforeAll(async () => {
  const health = await ollama.health();
  if (health.status !== 'available') throw new Error(`Ollama is not ready: ${health.status}`);
});

afterAll(() => {
  // Counts only: no page text or model output leaves the run.
  console.log(`\nExtraction eval · prompt ${EXTRACT_PROMPT_VERSION} · ${MODEL}`);
  console.table(
    rows.map((row) => ({
      fixture: row.fixture,
      title: row.titleCorrect ? 'ok' : 'WRONG',
      requirements: `${row.requirements.found}/${row.requirements.expected}`,
      importance: `${row.requirements.importanceCorrect}/${row.requirements.found}`,
      'not requirements': row.notRequirementsExtracted,
      unexpected: row.unexpectedRequirements,
      eligibility: `${row.eligibility.found}/${row.eligibility.expected}`,
      seconds: row.seconds.toFixed(1),
    })),
  );
  // Labelled texts of the synthetic fixtures only.
  for (const row of rows) {
    if (row.missed.length > 0) console.log(`${row.fixture} · missed: ${row.missed.join(' | ')}`);
    if (row.wrongImportance.length > 0) console.log(`${row.fixture} · wrong importance: ${row.wrongImportance.join(' | ')}`);
  }
});

describe(`extraction with ${MODEL}`, () => {
  it.each(fixtures)('$name', async ({ name, html, expected }) => {
    loadPage(html);
    const capture = capturePage(document, DEFAULT_CAPTURE_LIMITS);
    const started = performance.now();

    const extraction = await extractJob(
      (request, signal) => ollama.generate(request, signal),
      capture,
      MODEL,
      new AbortController().signal,
    );

    rows.push({ fixture: name, seconds: (performance.now() - started) / 1000, ...scoreExtraction(capture, extraction, expected) });
    expect(extraction).toBeDefined();
  });
});
