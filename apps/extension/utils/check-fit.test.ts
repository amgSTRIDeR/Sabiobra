import { describe, expect, it, vi } from 'vitest';
import { modelChoiceKey, type GenerateRequest, type GenerateResult, type ModelChoice, type PageCapture, type UserContext } from '@sabiobra/contracts';
import { ResultCache } from '@sabiobra/core';
import { extractionKey, type JobExtraction } from '@sabiobra/job-analyzer';
import { checkFit, fitKey, type FitStages } from './check-fit';

const capture: PageCapture = {
  url: 'https://jobs.example.com/1',
  title: 'Backend Engineer',
  language: 'en',
  blocks: [
    { id: 'b1', kind: 'heading', text: 'Backend Engineer' },
    { id: 'b2', kind: 'text', text: 'Remote, US only' },
    { id: 'b3', kind: 'list-item', text: '5+ years of TypeScript' },
  ],
  truncated: false,
  selectedBlockIds: [],
};

const extraction: JobExtraction = {
  title: { text: 'Backend Engineer', sourceBlockIds: ['b1'] },
  company: null,
  workMode: { modes: ['remote'], sourceBlockIds: ['b2'] },
  location: { text: 'Remote, US only', sourceBlockIds: ['b2'] },
  employmentType: null,
  schedule: null,
  salary: null,
  eligibility: [{ kind: 'hiring_location', text: 'US only', sourceBlockIds: ['b2'] }],
  requirements: [{ text: '5+ years of TypeScript', importance: 'required', category: 'experience', sourceBlockIds: ['b3'] }],
};

const context: UserContext = {
  version: 1,
  aboutMe: 'Location: Montevideo, Uruguay.\nProgramming: TypeScript, 4 years.',
  criteria: [
    { text: 'Remote work from Uruguay', importance: 'dealbreaker' },
    { text: 'No security clearance', importance: 'dealbreaker' },
  ],
  defaultRunInstruction: '',
};

const met = { status: 'met', sources: ['eligibility'], quote: '', reason: 'Not stated.' };
const notMet = { status: 'not_met', sources: ['e1'], quote: 'US only', reason: 'US only.' };

/** Answers each stage by the shape of the schema it asks for; every criterion gets `criterion`. */
function fakeOllama(criterion: unknown = met) {
  const answers: Record<string, unknown> = {
    extract: extraction,
    matches: { matches: [{ id: 'r1', status: 'partial', factIds: ['f2'] }] },
    criterion,
  };
  return vi.fn(async (request: GenerateRequest): Promise<GenerateResult> => {
    const fields = Object.keys((request.responseSchema as { properties: object }).properties);
    const stage = fields.includes('matches') ? 'matches' : fields.includes('quote') ? 'criterion' : 'extract';
    return {
      content: JSON.stringify(answers[stage]),
      finishReason: 'stop',
      usage: { promptTokens: 1000, outputTokens: 100, totalDurationMs: null },
    };
  });
}

function stages(): FitStages {
  return { extraction: new ResultCache(5), matches: new ResultCache(5), criteria: new ResultCache(5) };
}

const local: ModelChoice = { provider: 'ollama', model: 'qwen3:8b' };
const models = { 'job-analyzer.extract': local, 'job-analyzer.match': local, 'job-analyzer.criteria': local };
const input = { capture, models, context, runInstruction: 'Answer in Russian.' };

describe('checkFit', () => {
  it('runs extraction, the criteria check and matching, reporting each step', async () => {
    const generate = fakeOllama();
    const progress: string[] = [];

    const report = await checkFit(() => generate, stages(), input, new AbortController().signal, (text) => progress.push(text));

    expect(progress).toEqual([
      'Step 1/3: reading the job',
      'Step 2/3: checking your criteria (1/2)',
      'Step 2/3: checking your criteria (2/2)',
      'Step 3/3: matching your About me',
    ]);
    expect(report).toMatchObject({
      extraction,
      matches: [{ id: 'r1', status: 'partial', factIds: ['f2'] }],
      matchSkipped: false,
      score: { score: 50, coverage: 1 },
      criteriaResults: [
        { id: 'c1', status: 'met' },
        { id: 'c2', status: 'met' },
      ],
      verdict: { verdict: 'fits', reasons: [] },
    });
    expect(generate).toHaveBeenCalledTimes(4);
  });

  it('reports the tokens of each stage on its model, in the order the stages ran', async () => {
    const generate = fakeOllama();
    const cloud: ModelChoice = { provider: 'anthropic', model: 'claude-haiku-5-5' };

    const report = await checkFit(
      () => generate,
      stages(),
      { ...input, models: { ...models, 'job-analyzer.match': cloud } },
      new AbortController().signal,
      () => {},
    );

    expect(report.usage).toEqual([
      expect.objectContaining({ stage: 'extract', model: local, requests: 1, reused: false, inputTokens: 1000, outputTokens: 100 }),
      expect.objectContaining({ stage: 'criteria', model: local, requests: 2, inputTokens: 2000, outputTokens: 200 }),
      expect.objectContaining({ stage: 'match', model: cloud, requests: 1, inputTokens: 1000, outputTokens: 100 }),
    ]);
  });

  it('reports a stage taken from earlier results as reused, and no stage for skipped matching', async () => {
    const generate = fakeOllama(notMet);
    const cached = stages();
    await cached.extraction.getOrCompute(extractionKey(capture, modelChoiceKey(local)), async () => extraction);

    const report = await checkFit(() => generate, cached, input, new AbortController().signal, () => {});

    expect(report.usage).toEqual([
      expect.objectContaining({ stage: 'extract', requests: 0, reused: true, inputTokens: 0 }),
      expect.objectContaining({ stage: 'criteria', requests: 1, reused: false }),
    ]);
  });

  it('skips matching when a dealbreaker is not met', async () => {
    const generate = fakeOllama(notMet);
    const progress: string[] = [];

    const report = await checkFit(() => generate, stages(), input, new AbortController().signal, (text) => progress.push(text));

    expect(progress).toEqual(['Step 1/3: reading the job', 'Step 2/3: checking your criteria (1/2)']);
    expect(report).toMatchObject({
      matches: null,
      matchSkipped: true,
      score: null,
      criteriaResults: [
        { id: 'c1', status: 'not_met', quote: 'US only' },
        { id: 'c2', status: 'not_checked' },
      ],
      verdict: { verdict: 'not_a_fit', reasons: ['c1'] },
    });
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it('names the model of each step in the progress when asked to', async () => {
    const generate = fakeOllama();
    const cloud: ModelChoice = { provider: 'anthropic', model: 'claude-sonnet-5-5' };
    const progress: string[] = [];

    await checkFit(
      () => generate,
      stages(),
      { ...input, models: { ...models, 'job-analyzer.match': cloud }, describeModel: (choice) => `on ${choice.model}` },
      new AbortController().signal,
      (text) => progress.push(text),
    );

    expect(progress).toEqual([
      'Step 1/3: reading the job · on qwen3:8b',
      'Step 2/3: checking your criteria (1/2) · on qwen3:8b',
      'Step 2/3: checking your criteria (2/2) · on qwen3:8b',
      'Step 3/3: matching your About me · on claude-sonnet-5-5',
    ]);
  });

  it('sends the run instruction to matching and criteria but not to extraction', async () => {
    const generate = fakeOllama();

    await checkFit(() => generate, stages(), input, new AbortController().signal, () => {});

    const withInstruction = generate.mock.calls.map(([request]) =>
      request.messages.some((message) => message.content.includes('Answer in Russian.')),
    );
    expect(withInstruction).toEqual([false, true, true, true]);
  });

  it('runs each step on the model chosen for it', async () => {
    const generate = fakeOllama();
    const cloud: ModelChoice = { provider: 'anthropic', model: 'claude-sonnet-5-5', effort: 'low' };
    const generateFor = vi.fn((_choice: ModelChoice) => generate);

    await checkFit(
      generateFor,
      stages(),
      { ...input, models: { ...models, 'job-analyzer.match': cloud } },
      new AbortController().signal,
      () => {},
    );

    expect(generateFor.mock.calls.map(([choice]) => choice)).toEqual([local, local, cloud]);
    expect(generate.mock.calls.map(([request]) => request.model)).toEqual([
      'qwen3:8b',
      'qwen3:8b',
      'qwen3:8b',
      'claude-sonnet-5-5',
    ]);
  });

  it('reuses an extraction finished earlier', async () => {
    const generate = fakeOllama();
    const cached = stages();
    await cached.extraction.getOrCompute(extractionKey(capture, modelChoiceKey(local)), async () => extraction);

    await checkFit(() => generate, cached, input, new AbortController().signal, () => {});

    expect(generate).toHaveBeenCalledTimes(3);
  });

  it('skips matching without About me', async () => {
    const generate = fakeOllama();
    const progress: string[] = [];

    const report = await checkFit(
      () => generate,
      stages(),
      { ...input, context: { ...context, aboutMe: '  \n' } },
      new AbortController().signal,
      (text) => progress.push(text),
    );

    expect(progress).toEqual([
      'Step 1/2: reading the job',
      'Step 2/2: checking your criteria (1/2)',
      'Step 2/2: checking your criteria (2/2)',
    ]);
    expect(report).toMatchObject({ matches: null, matchSkipped: false, score: null });
  });

  it('skips the criteria check without criteria', async () => {
    const generate = fakeOllama();

    const report = await checkFit(
      () => generate,
      stages(),
      { ...input, context: { ...context, criteria: [] } },
      new AbortController().signal,
      () => {},
    );

    expect(report).toMatchObject({ criteriaResults: [], verdict: null });
    expect(generate).toHaveBeenCalledTimes(2);
  });
});

describe('fitKey', () => {
  const key = fitKey(input);

  it.each([
    ['page', () => fitKey({ ...input, capture: { ...capture, blocks: capture.blocks.slice(1) } })],
    ['model of a step', () => fitKey({ ...input, models: { ...models, 'job-analyzer.criteria': { provider: 'ollama', model: 'qwen3:4b' } } })],
    ['provider of a step', () => fitKey({ ...input, models: { ...models, 'job-analyzer.match': { provider: 'openai-compatible', model: 'qwen3:8b' } } })],
    ['About me', () => fitKey({ ...input, context: { ...context, aboutMe: 'Other' } })],
    ['criteria', () => fitKey({ ...input, context: { ...context, criteria: [] } })],
    ['run instruction', () => fitKey({ ...input, runInstruction: '' })],
  ])('changes with the %s', (_case, other) => {
    expect(other()).not.toBe(key);
  });

  it('ignores the saved default instruction, which reaches the run only through the run instruction', () => {
    expect(fitKey({ ...input, context: { ...context, defaultRunInstruction: 'Other' } })).toBe(key);
  });
});
