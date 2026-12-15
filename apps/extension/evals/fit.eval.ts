// LLM eval of matching, the eligibility check and the criteria check on hand-written extractions of the synthetic postings
// (ADR 0002, C2). Runs only through `pnpm eval` in the one-off `eval` container (PROJECT.md §14.1);
// runs send the synthetic scenarios only and cost money.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GenerateResult } from '@sabiobra/contracts';
import {
  aboutMeFacts,
  checkCriteria,
  checkEligibility,
  CRITERIA_PROMPT_VERSION,
  ELIGIBILITY_PROMPT_VERSION,
  fitVerdict,
  MATCH_PROMPT_VERSION,
  matchRequirements,
} from '@sabiobra/job-analyzer';
import { CHOICE, ensureProviderReady, MODEL_TEXT, printTokenTotals, Usage } from './eval-provider';
import {
  criterionAnswerCheck,
  parseFitFixture,
  scoreFit,
  type CitationProblem,
  type FitEvalScore,
  type QuoteShape,
  type UnknownSourceKind,
} from './score-fit';

const scenarios = import.meta.glob<string>('../../../tests/fixtures/fit/*.json', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const fixtures = Object.entries(scenarios).map(([path, json]) => ({
  name: path.split('/').pop()?.replace('.json', '') ?? path,
  fixture: parseFitFixture(JSON.parse(json)),
}));

type Row = FitEvalScore & {
  scenario: string;
  matchSeconds: number;
  eligibilitySeconds: number;
  /** The status the model gave each condition, labelled or not; statuses, not model text. */
  conditions: string[];
  /** IDs of the conditions and criteria that decided the verdict. */
  reasons: string[];
  criteriaSeconds: number;
  inputTokens: number | null;
  outputTokens: number | null;
  cachedTokens: number | null;
  /** Met or not met answers that the citation check turned into unclear. */
  /** Kinds of unknown sources, or shapes of a quote not found. */
  rejected: { text: string; said: string; problem: CitationProblem; kinds: (UnknownSourceKind | QuoteShape)[] }[];
};
const rows: Row[] = [];

beforeAll(ensureProviderReady);

afterAll(() => {
  // Counts and labelled texts of the synthetic scenarios only, never model output.
  console.log(
    `\nFit eval · match ${MATCH_PROMPT_VERSION} · eligibility ${ELIGIBILITY_PROMPT_VERSION} · criteria ${CRITERIA_PROMPT_VERSION} · ${MODEL_TEXT}`,
  );
  console.table(
    rows.map((row) => ({
      scenario: row.scenario,
      matches: `${row.matches.correct}/${row.matches.expected}`,
      'fit score': `${row.score.got ?? '—'} (expected ${row.score.expected ?? '—'})`,
      eligibility: `${row.eligibility.correct}/${row.eligibility.expected}`,
      conditions: row.conditions.join(', ') || '—',
      criteria: `${row.criteria.correct}/${row.criteria.expected}`,
      'rejected citations': row.rejected.length,
      verdict: row.verdict.got === row.verdict.expected ? `${row.verdict.got} ok` : `${row.verdict.got} WRONG`,
      'decided by': row.reasons.join(', ') || '—',
      'tokens in': row.inputTokens ?? '?',
      'tokens out': row.outputTokens ?? '?',
      'cached in': row.cachedTokens ?? '—',
      'seconds match / eligibility / criteria': `${row.matchSeconds.toFixed(1)} / ${row.eligibilitySeconds.toFixed(1)} / ${row.criteriaSeconds.toFixed(1)}`,
    })),
  );
  printTokenTotals(rows);
  for (const row of rows) {
    for (const wrong of row.matches.wrong) {
      console.log(`${row.scenario} · match "${wrong.text}": ${wrong.got}, expected ${wrong.expected}`);
    }
    for (const wrong of row.eligibility.wrong) {
      console.log(`${row.scenario} · condition "${wrong.text}": ${wrong.got}, expected ${wrong.expected}`);
    }
    for (const wrong of row.criteria.wrong) {
      console.log(`${row.scenario} · criterion "${wrong.text}": ${wrong.got}, expected ${wrong.expected}`);
    }
    for (const item of row.rejected) {
      console.log(
        `${row.scenario} · criterion "${item.text}": the model said ${item.said}, rejected for ${item.problem}${item.kinds.length > 0 ? ` (${item.kinds.join(', ')})` : ''}`,
      );
    }
    if (row.verdict.got !== row.verdict.expected) {
      console.log(`${row.scenario} · verdict ${row.verdict.got ?? 'none'}, expected ${row.verdict.expected ?? 'none'}`);
    }
  }
});

describe(`fit with ${MODEL_TEXT}`, () => {
  it.each(fixtures)('$name', async ({ name, fixture }) => {
    const usage = new Usage();
    const signal = new AbortController().signal;
    const facts = aboutMeFacts(fixture.aboutMe);
    const criteria = fixture.criteria.map(({ text, importance }) => ({ text, importance }));

    const matchStarted = performance.now();
    const matches = await matchRequirements(usage.generate, fixture.extraction, facts, CHOICE.model, signal);
    const eligibilityStarted = performance.now();
    const eligibility = await checkEligibility(usage.generate, fixture.extraction, facts, CHOICE.model, signal);
    const criteriaStarted = performance.now();
    // The last answer per criterion, to tell the model's judgement from a rejected citation.
    const answers = new Map<string, GenerateResult>();
    let current = '';
    const results = await checkCriteria(
      async (request, abort) => {
        const result = await usage.generate(request, abort);
        answers.set(current, result);
        return result;
      },
      fixture.extraction,
      criteria,
      facts,
      CHOICE.model,
      signal,
      // Every criterion has a label, so none is left unchecked.
      { checkAll: true },
      (_step, _total, id) => {
        current = id;
      },
    );
    const rejected = fixture.criteria.flatMap(({ text }, index) => {
      const answer = answers.get(`c${index + 1}`);
      const check = answer === undefined ? null : criterionAnswerCheck(answer, fixture.extraction);
      return check?.problem
        ? [{ text, said: check.said, problem: check.problem, kinds: [...check.unknownSources, ...check.quoteShapes] }]
        : [];
    });

    rows.push({
      scenario: name,
      matchSeconds: (eligibilityStarted - matchStarted) / 1000,
      eligibilitySeconds: (criteriaStarted - eligibilityStarted) / 1000,
      conditions: eligibility.map((check) => `${check.id} ${check.status}`),
      reasons: fitVerdict(eligibility, criteria, results)?.reasons ?? [],
      criteriaSeconds: (performance.now() - criteriaStarted) / 1000,
      ...usage.totals(),
      ...scoreFit(fixture, matches, results, eligibility),
      rejected,
    });
    expect(results).toHaveLength(criteria.length);
    expect(eligibility).toHaveLength(fixture.eligibility.length);
  });
});
