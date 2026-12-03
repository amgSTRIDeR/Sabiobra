import { describe, expect, it, vi } from 'vitest';
import type { GenerateRequest, GenerateResult } from '@sabiobra/contracts';
import { LlmError } from './ollama-provider';
import { generateFor, type Providers } from './router';

const result: GenerateResult = { content: '{}', finishReason: 'stop', usage: { promptTokens: null, outputTokens: null, totalDurationMs: null } };
const request: GenerateRequest = {
  model: 'ignored',
  messages: [{ role: 'user', content: 'x' }],
  maxOutputTokens: 10,
  temperature: 0,
  contextLimit: 100,
};

function providers() {
  return {
    ollama: { generate: vi.fn<Providers['ollama']['generate']>().mockResolvedValue(result) },
    anthropic: { generate: vi.fn<Providers['ollama']['generate']>().mockResolvedValue(result) },
    openaiCompatible: { generate: vi.fn<Providers['ollama']['generate']>().mockResolvedValue(result) },
  };
}

describe('generateFor', () => {
  it('sends the request to the chosen provider with the chosen model and effort', async () => {
    const all = providers();
    const signal = new AbortController().signal;

    await generateFor({ provider: 'anthropic', model: 'claude-haiku-5-5', effort: 'low' }, all)(request, signal);

    expect(all.anthropic.generate).toHaveBeenCalledWith({ ...request, model: 'claude-haiku-5-5', effort: 'low' }, signal);
    expect(all.ollama.generate).not.toHaveBeenCalled();
    expect(all.openaiCompatible.generate).not.toHaveBeenCalled();
  });

  it('drops an effort the request carries when the choice has none', async () => {
    const all = providers();

    await generateFor({ provider: 'ollama', model: 'qwen3:8b' }, all)({ ...request, effort: 'high' }, new AbortController().signal);

    expect(all.ollama.generate.mock.calls[0]?.[0]).not.toHaveProperty('effort');
  });

  it('never falls back to another provider when the chosen one fails', async () => {
    const all = providers();
    all.openaiCompatible.generate.mockRejectedValue(new LlmError('RUNTIME_UNAVAILABLE', 'down'));

    await expect(
      generateFor({ provider: 'openai-compatible', model: 'm' }, all)(request, new AbortController().signal),
    ).rejects.toMatchObject({ code: 'RUNTIME_UNAVAILABLE' });
    expect(all.ollama.generate).not.toHaveBeenCalled();
    expect(all.anthropic.generate).not.toHaveBeenCalled();
  });

  it('throws PROVIDER_AUTH_FAILED for a cloud provider that is not configured', async () => {
    const { ollama } = providers();

    await expect(
      generateFor({ provider: 'anthropic', model: 'm' }, { ollama })(request, new AbortController().signal),
    ).rejects.toMatchObject({ code: 'PROVIDER_AUTH_FAILED', provider: 'anthropic' });
    expect(ollama.generate).not.toHaveBeenCalled();
  });
});
