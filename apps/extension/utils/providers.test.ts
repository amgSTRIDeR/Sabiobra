import { describe, expect, it, vi } from 'vitest';
import type { ModelChoice } from '@sabiobra/contracts';
import { buildProviders, checkProviderAccess, modelLabel } from './providers';

const claude: ModelChoice = { provider: 'anthropic', model: 'claude-sonnet-5-5' };
const compat: ModelChoice = { provider: 'openai-compatible', model: 'gpt-5-mini' };
const settings = {
  anthropic: { apiKey: 'sk-ant' },
  // Stored by earlier versions; the extension no longer offers it (ADR 0004).
  openaiCompatible: { baseUrl: 'https://openrouter.ai/api/v1', apiKey: 'sk' },
};

describe('checkProviderAccess', () => {
  it('asks only about the exact Claude API origin, once', async () => {
    const contains = vi.fn(async (_pattern: string) => true);

    await checkProviderAccess([claude, { ...claude, effort: 'low' }], settings, contains);

    expect(contains.mock.calls).toEqual([['https://api.anthropic.com/*']]);
  });

  it('throws PROVIDER_PERMISSION_REQUIRED when the origin is not granted', async () => {
    await expect(checkProviderAccess([claude], settings, async () => false)).rejects.toMatchObject({
      code: 'PROVIDER_PERMISSION_REQUIRED',
      provider: 'anthropic',
    });
  });

  it('throws PROVIDER_AUTH_FAILED when no Claude API key is saved', async () => {
    await expect(checkProviderAccess([claude], {}, async () => true)).rejects.toMatchObject({
      code: 'PROVIDER_AUTH_FAILED',
      provider: 'anthropic',
    });
  });

  it('refuses a provider the extension does not offer, even when one is stored', async () => {
    await expect(checkProviderAccess([compat], settings, async () => true)).rejects.toMatchObject({
      code: 'PROVIDER_AUTH_FAILED',
      provider: 'openai-compatible',
    });
  });
});

describe('modelLabel', () => {
  it('names the model and the host its data goes to', () => {
    expect(modelLabel(claude)).toBe('claude-sonnet-5-5 via api.anthropic.com');
  });
});

describe('buildProviders', () => {
  it('creates the Claude API provider only when a key is saved, and nothing else', () => {
    expect(Object.keys(buildProviders({}))).toEqual([]);
    expect(Object.keys(buildProviders(settings))).toEqual(['anthropic']);
  });
});
