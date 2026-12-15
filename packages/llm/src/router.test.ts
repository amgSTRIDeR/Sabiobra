import { describe, expect, it, vi } from 'vitest';
import type { GenerateRequest, GenerateResult } from '@sabiobra/contracts';
import { LlmError } from './llm-error';
import { generateFor } from './router';

const result: GenerateResult = {
  content: '{}',
  finishReason: 'stop',
  usage: { promptTokens: null, outputTokens: null, totalDurationMs: null },
};
const request: GenerateRequest = {
  model: 'ignored',
  messages: [{ role: 'user', content: 'x' }],
  maxOutputTokens: 10,
  temperature: 0,
  contextLimit: 100,
};

type GenerateMock = (request: GenerateRequest, signal?: AbortSignal) => Promise<GenerateResult>;

function providers() {
  return {
    anthropic: { generate: vi.fn<GenerateMock>().mockResolvedValue(result) },
    openaiCompatible: { generate: vi.fn<GenerateMock>().mockResolvedValue(result) },
  };
}

describe('generateFor', () => {
  it('sends the request to the chosen provider with the chosen model and effort', async () => {
    const all = providers();
    const signal = new AbortController().signal;

    await generateFor({ provider: 'anthropic', model: 'claude-haiku-5-5', effort: 'low' }, all)(request, signal);

    expect(all.anthropic.generate).toHaveBeenCalledWith({ ...request, model: 'claude-haiku-5-5', effort: 'low' }, signal);
    expect(all.openaiCompatible.generate).not.toHaveBeenCalled();
  });

  it('drops an effort the request carries when the choice has none', async () => {
    const all = providers();

    await generateFor({ provider: 'anthropic', model: 'claude-haiku-5-5' }, all)(
      { ...request, effort: 'high' },
      new AbortController().signal,
    );

    expect(all.anthropic.generate.mock.calls[0]?.[0]).not.toHaveProperty('effort');
  });

  it('never falls back to another provider when the chosen one fails', async () => {
    const all = providers();
    all.openaiCompatible.generate.mockRejectedValue(
      new LlmError('RUNTIME_UNAVAILABLE', 'down', { provider: 'openai-compatible' }),
    );

    await expect(
      generateFor({ provider: 'openai-compatible', model: 'm' }, all)(request, new AbortController().signal),
    ).rejects.toMatchObject({ code: 'RUNTIME_UNAVAILABLE' });
    expect(all.anthropic.generate).not.toHaveBeenCalled();
  });

  it('throws PROVIDER_AUTH_FAILED for a provider that is not configured', async () => {
    const { openaiCompatible } = providers();

    await expect(
      generateFor({ provider: 'anthropic', model: 'm' }, { openaiCompatible })(request, new AbortController().signal),
    ).rejects.toMatchObject({ code: 'PROVIDER_AUTH_FAILED', provider: 'anthropic' });
    expect(openaiCompatible.generate).not.toHaveBeenCalled();
  });
});
