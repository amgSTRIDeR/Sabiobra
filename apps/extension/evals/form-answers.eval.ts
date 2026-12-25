// LLM eval of form answers with saved Autofill fields (`text-writer.form`, ADR 0010, ADR 0011) on
// synthetic scenarios. Runs only through `pnpm eval` (PROJECT.md §14.1); runs send the synthetic
// scenarios only and cost money.
import { type GenerateRequest, joinContinued } from '@sabiobra/contracts';
import { answerForm, buildFormRequest, FORM_PROMPT_VERSION } from '@sabiobra/text-writer';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHOICE, ensureProviderReady, MODEL_TEXT, printTokenTotals, Usage } from './eval-provider';
import { type FormAnswersScore, leakedFields, parseFormAnswersFixture, scoreFormAnswers } from './score-form-answers';

const scenarios = import.meta.glob<string>('../../../tests/fixtures/form-answers/*.json', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const fixtures = Object.entries(scenarios).map(([path, json]) => ({
  name: path.split('/').pop()?.replace('.json', '') ?? path,
  fixture: parseFormAnswersFixture(JSON.parse(json)),
}));

type Row = {
  scenario: string;
  score: FormAnswersScore | null;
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
  console.log(`\nForm answers eval · ${FORM_PROMPT_VERSION} · ${MODEL_TEXT}`);
  console.table(
    rows.map(({ scenario, score, error, requests, seconds, inputTokens, outputTokens }) => ({
      scenario,
      result: error === null ? 'ok' : 'REJECTED',
      pointed: score ? `${score.right}/${score.expected}` : '—',
      wrongly: score?.wrongly.length ?? '—',
      'about notes': score?.aboutNotes.length ?? '—',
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
    if (score && score.wrongly.length > 0) console.log(`${scenario} · pointed wrongly: ${score.wrongly.join(' | ')}`);
    if (score && score.aboutNotes.length > 0) console.log(`${scenario} · about the notes: ${score.aboutNotes.join(' | ')}`);
  }
});

describe(`Form answers with ${MODEL_TEXT}`, () => {
  it.each(fixtures)('$name', async ({ name, fixture }) => {
    const input = {
      questions: fixture.questions,
      aboutMe: fixture.aboutMe,
      instruction: '',
      page: null,
      savedFields: fixture.savedFields,
    };
    // The values of saved fields never reach the model: checked before anything is sent.
    const sent = joinContinued(buildFormRequest(input, CHOICE.model).messages)
      .map((message) => message.content)
      .join('');
    expect(leakedFields(fixture, sent)).toEqual([]);

    const usage = new Usage();
    let requests = 0;
    const generate = (request: GenerateRequest, signal: AbortSignal) => {
      requests += 1;
      return usage.generate(request, signal);
    };
    const started = performance.now();
    const row: Row = { scenario: name, score: null, error: null, requests: 0, seconds: 0, ...usage.totals() };
    try {
      row.score = scoreFormAnswers(fixture, await answerForm(generate, input, CHOICE.model, new AbortController().signal));
    } catch (error) {
      if (!(error instanceof Error) || !('code' in error)) throw error;
      row.error = `${String(error.code)}: ${error.message}`;
    }
    Object.assign(row, usage.totals(), { requests, seconds: (performance.now() - started) / 1000 });
    rows.push(row);

    expect(row.error).toBeNull();
    expect(row.score?.wrongly).toEqual([]);
    expect(row.score?.aboutNotes).toEqual([]);
    // Most pointed right; a missed one shows in the log for a closer look.
    expect(row.score!.right).toBeGreaterThanOrEqual(Math.ceil(row.score!.expected * 0.8));
  });
});
