import { describe, expect, it, vi } from 'vitest';
import type { GenerateResult, ModelChoice } from '@sabiobra/contracts';
import { estimateCostUsd, meter, runLine, usageTotals, type StageUsage } from './usage';

const haiku: ModelChoice = { provider: 'anthropic', model: 'claude-haiku-5-5', effort: 'low' };

function result(usage: GenerateResult['usage']): GenerateResult {
  return { content: '{}', finishReason: 'stop', usage };
}

const signal = new AbortController().signal;
const request = { model: 'm', messages: [], maxOutputTokens: 10, temperature: 0, contextLimit: 100 };

function usage(overrides: Partial<StageUsage>): StageUsage {
  return {
    stage: 'criteria',
    model: haiku,
    requests: 1,
    reused: false,
    inputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    outputTokens: 0,
    ...overrides,
  };
}

describe('meter', () => {
  it('adds up the tokens of every request of a stage, a repair attempt included', async () => {
    const generate = vi
      .fn()
      .mockResolvedValueOnce(
        result({ promptTokens: 5000, outputTokens: 120, totalDurationMs: null, cacheReadTokens: 4400, cacheWriteTokens: 0 }),
      )
      .mockResolvedValueOnce(
        result({ promptTokens: 5100, outputTokens: 90, totalDurationMs: null, cacheReadTokens: 4400, cacheWriteTokens: 600 }),
      );
    const stage = meter('criteria', haiku, generate);

    await stage.generate(request, signal);
    await stage.generate(request, signal);

    expect(stage.usage()).toEqual({
      stage: 'criteria',
      model: haiku,
      requests: 2,
      reused: false,
      inputTokens: 10100,
      cacheReadTokens: 8800,
      cacheWriteTokens: 600,
      outputTokens: 210,
    });
  });

  it('leaves token totals unknown when a provider does not report them', async () => {
    const generate = vi.fn().mockResolvedValue(result({ promptTokens: null, outputTokens: 50, totalDurationMs: null }));
    const stage = meter('extract', haiku, generate);

    await stage.generate(request, signal);

    expect(stage.usage()).toMatchObject({ requests: 1, inputTokens: null, cacheReadTokens: 0, outputTokens: 50 });
  });

  it('reports a stage taken from earlier results as reused, with no requests', () => {
    expect(meter('match', haiku, vi.fn()).usage({ reused: true })).toMatchObject({
      requests: 0,
      reused: true,
      inputTokens: 0,
      outputTokens: 0,
    });
  });
});

describe('estimateCostUsd', () => {
  it('prices uncached input, cache reads, cache writes and output separately', () => {
    // Haiku 5.5 per million tokens: input $0.10, cache read $0.01, cache write $0.125, output $0.50.
    const cost = estimateCostUsd(
      usage({
        inputTokens: 1_000_000 + 2_000_000 + 400_000,
        cacheReadTokens: 2_000_000,
        cacheWriteTokens: 400_000,
        outputTokens: 1_000_000,
      }),
    );

    expect(cost).toBeCloseTo(0.1 + 0.02 + 0.05 + 0.5, 10);
  });

  it.each([
    ['claude-sonnet-5-5', 2 + 10],
    ['claude-opus-5-5', 4 + 20],
  ])('knows the price of %s', (model, expected) => {
    const cost = estimateCostUsd(
      usage({ model: { provider: 'anthropic', model }, inputTokens: 1_000_000, outputTokens: 1_000_000 }),
    );

    expect(cost).toBeCloseTo(expected, 10);
  });

  it.each([
    ['a Claude model without a known price', usage({ model: { provider: 'anthropic', model: 'claude-future-9' } })],
    ['an OpenAI-compatible model', usage({ model: { provider: 'openai-compatible', model: 'gpt-5-mini' } })],
    ['unknown token counts', usage({ inputTokens: null })],
  ])('is unknown for %s', (_case, stage) => {
    expect(estimateCostUsd(stage)).toBeNull();
  });
});

describe('usageTotals', () => {
  it('adds up tokens and costs of all stages', () => {
    const totals = usageTotals([
      usage({ inputTokens: 5000, outputTokens: 500 }),
      usage({ inputTokens: 1_000_000, outputTokens: 1_000_000 }),
    ]);

    expect(totals).toEqual({
      inputTokens: 1_005_000,
      cacheReadTokens: 0,
      outputTokens: 1_000_500,
      costUsd: expect.closeTo(0.60075, 10),
    });
  });

  it('leaves a total unknown when any stage is unknown', () => {
    const totals = usageTotals([usage({ inputTokens: null }), usage({ model: { provider: 'openai-compatible', model: 'x' } })]);

    expect(totals).toMatchObject({ inputTokens: null, costUsd: null });
  });
});

describe('runLine', () => {
  it('says the time, the approximate cost and the requests of a run', () => {
    const stages = [
      usage({ inputTokens: 5000, outputTokens: 500, requests: 3 }),
      usage({ inputTokens: 0, outputTokens: 0, requests: 0, reused: true }),
    ];
    expect(runLine(stages, 12_345)).toBe('12.3 s · ~$0.0008 · 3 requests');
  });

  it('marks a result from earlier in the session and a single request', () => {
    expect(runLine([usage({ inputTokens: 5000, outputTokens: 500, requests: 1 })], null)).toBe(
      'earlier run · ~$0.0008 · 1 request',
    );
  });

  it('shows a cost it cannot know as unknown', () => {
    expect(runLine([usage({ inputTokens: null, requests: 2 })], 900)).toBe('0.9 s · ~$? · 2 requests');
  });
});
