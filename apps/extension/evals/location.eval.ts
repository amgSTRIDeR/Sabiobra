// LLM eval of where a job hires: the eligibility check and the criteria check on hand-written
// extractions that hold only the location and the conditions (PROJECT.md §10.1). Runs only through
// `pnpm eval` (PROJECT.md §14.1); runs send the synthetic scenarios only and cost money.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  aboutMeFacts,
  checkCriteria,
  checkEligibility,
  CRITERIA_PROMPT_VERSION,
  ELIGIBILITY_PROMPT_VERSION,
} from '@sabiobra/job-analyzer';
import { CHOICE, ensureProviderReady, MODEL_TEXT, printTokenTotals, Usage } from './eval-provider';
import { parseLocationFixture, scoreLocation } from './score-location';

const scenarios = import.meta.glob<string>('../../../tests/fixtures/location/*.json', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const fixtures = Object.entries(scenarios).map(([path, json]) => ({
  name: path.split('/').pop()?.replace('.json', '') ?? path,
  fixture: parseLocationFixture(JSON.parse(json)),
}));

type Row = ReturnType<typeof scoreLocation> & {
  scenario: string;
  inputTokens: number | null;
  outputTokens: number | null;
  cachedTokens: number | null;
};
const rows: Row[] = [];

beforeAll(ensureProviderReady);

afterAll(() => {
  // Counts and labelled texts of the synthetic scenarios only, never model output.
  console.log(
    `\nLocation eval · eligibility ${ELIGIBILITY_PROMPT_VERSION} · criteria ${CRITERIA_PROMPT_VERSION} · ${MODEL_TEXT}`,
  );
  console.table(
    rows.map((row) => ({
      scenario: row.scenario,
      eligibility: `${row.eligibility.correct}/${row.eligibility.expected}`,
      criteria: `${row.criteria.correct}/${row.criteria.expected}`,
      'tokens in': row.inputTokens ?? '?',
      'tokens out': row.outputTokens ?? '?',
      'cached in': row.cachedTokens ?? '—',
    })),
  );
  printTokenTotals(rows);
  for (const row of rows) {
    for (const wrong of [...row.eligibility.wrong, ...row.criteria.wrong]) {
      console.log(`${row.scenario} · "${wrong.text}": ${wrong.got}, expected ${wrong.expected}`);
    }
  }
});

describe(`where the job hires, with ${MODEL_TEXT}`, () => {
  it.each(fixtures)('$name', async ({ name, fixture }) => {
    const usage = new Usage();
    const signal = new AbortController().signal;
    const facts = aboutMeFacts(fixture.aboutMe);
    const criteria = fixture.criteria.map(({ text, importance }) => ({ text, importance }));

    const eligibility = await checkEligibility(usage.generate, fixture.extraction, facts, CHOICE.model, signal);
    const results = await checkCriteria(usage.generate, fixture.extraction, criteria, facts, CHOICE.model, signal, {
      checkAll: true,
    });

    const scored = scoreLocation(
      fixture,
      eligibility.map((check) => check.status),
      results.map((result) => result.status),
    );
    rows.push({ scenario: name, ...scored, ...usage.totals() });
    // The report is the result; the test fails only on a broken run, not on a wrong judgement.
    expect(results).toHaveLength(criteria.length);
  });
});
