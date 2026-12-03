import { describe, expect, it } from 'vitest';
import { loadProviderSettings, originPattern, saveProviderSettings } from './provider-setting';
import type { SettingsStorage } from './model-setting';

function memoryStorage(initial: Record<string, unknown> = {}): SettingsStorage & { data: Record<string, unknown> } {
  const data = { ...initial };
  return {
    data,
    get: async (keys) => Object.fromEntries((Array.isArray(keys) ? keys : [keys]).map((key) => [key, data[key]])),
    set: async (items) => {
      Object.assign(data, items);
    },
  };
}

describe('provider settings', () => {
  it('round-trips both providers with a normalised base URL', async () => {
    const storage = memoryStorage();

    await saveProviderSettings(storage, {
      anthropic: { apiKey: 'sk-ant-1' },
      openaiCompatible: { baseUrl: 'https://openrouter.ai/api/v1/', apiKey: 'sk-2' },
    });

    await expect(loadProviderSettings(storage)).resolves.toEqual({
      anthropic: { apiKey: 'sk-ant-1' },
      openaiCompatible: { baseUrl: 'https://openrouter.ai/api/v1', apiKey: 'sk-2' },
    });
  });

  it('refuses to save an http base URL', async () => {
    await expect(
      saveProviderSettings(memoryStorage(), { openaiCompatible: { baseUrl: 'http://x.example/v1', apiKey: 'k' } }),
    ).rejects.toThrow();
  });

  it.each([undefined, 'garbage', { openaiCompatible: { baseUrl: 'http://x', apiKey: 'k' } }])(
    'loads no providers from %j',
    async (value) => {
      await expect(loadProviderSettings(memoryStorage({ 'settings.providers': value }))).resolves.toEqual({});
    },
  );
});

describe('originPattern', () => {
  it('requests exactly the origin of the base URL', () => {
    expect(originPattern('https://openrouter.ai/api/v1')).toBe('https://openrouter.ai/*');
  });
});
