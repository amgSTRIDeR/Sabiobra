import { describe, expect, it, vi } from 'vitest';
import type { ModelChoice } from '@sabiobra/contracts';
import { buildProviders, checkCloudAccess, modelLabel } from './providers';

const local: ModelChoice = { provider: 'ollama', model: 'qwen3:8b' };
const claude: ModelChoice = { provider: 'anthropic', model: 'claude-sonnet-5-5' };
const compat: ModelChoice = { provider: 'openai-compatible', model: 'gpt-5-mini' };
const settings = {
  anthropic: { apiKey: 'sk-ant' },
  openaiCompatible: { baseUrl: 'https://openrouter.ai/api/v1', apiKey: 'sk' },
};

describe('checkCloudAccess', () => {
  it('asks only about the exact origins of the chosen cloud providers', async () => {
    const contains = vi.fn(async (_pattern: string) => true);

    await checkCloudAccess([local, claude, compat, claude], settings, contains);

    expect(contains.mock.calls.map(([pattern]) => pattern).sort()).toEqual([
      'https://api.anthropic.com/*',
      'https://openrouter.ai/*',
    ]);
  });

  it('needs nothing for local models', async () => {
    const contains = vi.fn(async (_pattern: string) => false);

    await expect(checkCloudAccess([local], {}, contains)).resolves.toBeUndefined();
    expect(contains).not.toHaveBeenCalled();
  });

  it('throws PROVIDER_PERMISSION_REQUIRED when the origin is not granted', async () => {
    await expect(checkCloudAccess([compat], settings, async () => false)).rejects.toMatchObject({
      code: 'PROVIDER_PERMISSION_REQUIRED',
      provider: 'openai-compatible',
    });
  });

  it('throws PROVIDER_AUTH_FAILED when a chosen provider is not configured', async () => {
    await expect(checkCloudAccess([claude], {}, async () => true)).rejects.toMatchObject({
      code: 'PROVIDER_AUTH_FAILED',
      provider: 'anthropic',
    });
  });
});

describe('modelLabel', () => {
  it('marks local models as local and cloud models with their provider host', () => {
    expect(modelLabel(local, settings)).toBe('qwen3:8b, local');
    expect(modelLabel(claude, settings)).toBe('claude-sonnet-5-5 via api.anthropic.com');
    expect(modelLabel(compat, settings)).toBe('gpt-5-mini via openrouter.ai');
  });
});

describe('buildProviders', () => {
  it('creates cloud providers only for configured ones', () => {
    expect(Object.keys(buildProviders({})).sort()).toEqual(['ollama']);
    expect(Object.keys(buildProviders(settings)).sort()).toEqual(['anthropic', 'ollama', 'openaiCompatible']);
  });
});
