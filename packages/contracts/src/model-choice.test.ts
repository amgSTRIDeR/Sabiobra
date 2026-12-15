import { describe, expect, it } from 'vitest';
import { modelChoiceKey, modelChoiceSchema, providerSettingsSchema } from './model-choice';

describe('modelChoiceSchema', () => {
  it.each([
    { provider: 'anthropic', model: 'claude-haiku-5-5' },
    { provider: 'anthropic', model: 'claude-sonnet-5-5', effort: 'low' },
    { provider: 'openai-compatible', model: 'gpt-5-mini', effort: 'medium' },
  ])('accepts %j', (choice) => {
    expect(modelChoiceSchema.parse(choice)).toEqual(choice);
  });

  it.each([
    ['an unknown provider', { provider: 'gemini', model: 'x' }],
    ['the removed local provider', { provider: 'ollama', model: 'qwen3:8b' }],
    ['an empty model', { provider: 'anthropic', model: '' }],
    ['an unknown effort', { provider: 'anthropic', model: 'x', effort: 'max' }],
    ['an extra field', { provider: 'anthropic', model: 'x', endpoint: 'http://evil' }],
  ])('rejects %s', (_case, choice) => {
    expect(modelChoiceSchema.safeParse(choice).success).toBe(false);
  });
});

describe('modelChoiceKey', () => {
  it('differs by provider, model and effort, so a cached result never crosses them', () => {
    const keys = [
      modelChoiceKey({ provider: 'anthropic', model: 'm' }),
      modelChoiceKey({ provider: 'openai-compatible', model: 'm' }),
      modelChoiceKey({ provider: 'openai-compatible', model: 'n' }),
      modelChoiceKey({ provider: 'openai-compatible', model: 'n', effort: 'low' }),
    ];

    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('providerSettingsSchema', () => {
  it('accepts both providers and normalises the base URL without a trailing slash', () => {
    expect(
      providerSettingsSchema.parse({
        anthropic: { apiKey: 'sk-ant-1' },
        openaiCompatible: { baseUrl: 'https://api.openai.com/v1/', apiKey: 'sk-1' },
      }),
    ).toEqual({
      anthropic: { apiKey: 'sk-ant-1' },
      openaiCompatible: { baseUrl: 'https://api.openai.com/v1', apiKey: 'sk-1' },
    });
  });

  it('accepts no providers at all', () => {
    expect(providerSettingsSchema.parse({})).toEqual({});
  });

  it.each([
    ['plain http', 'http://api.example.com/v1'],
    ['loopback', 'https://127.0.0.1/v1'],
    ['credentials in the URL', 'https://user:pass@api.example.com/v1'],
    ['a query', 'https://api.example.com/v1?x=1'],
    ['not a URL', 'api.example.com'],
  ])('rejects a base URL with %s', (_case, baseUrl) => {
    expect(providerSettingsSchema.safeParse({ openaiCompatible: { baseUrl, apiKey: 'k' } }).success).toBe(false);
  });

  it('rejects an empty API key', () => {
    expect(providerSettingsSchema.safeParse({ anthropic: { apiKey: ' ' } }).success).toBe(false);
  });
});
