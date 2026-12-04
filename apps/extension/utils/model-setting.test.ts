import { describe, expect, it } from 'vitest';
import {
  EMPTY_MODEL_SETTINGS,
  loadModelSettings,
  newChoice,
  resolveModels,
  saveModelSettings,
  type ModelSettings,
  type SettingsStorage,
} from './model-setting';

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

const local = { provider: 'ollama' as const, model: 'qwen3:8b' };
const cloud = { provider: 'anthropic' as const, model: 'claude-sonnet-5-5', effort: 'low' as const };

describe('model settings', () => {
  it('round-trips a default and per-action choices', async () => {
    const storage = memoryStorage();
    const settings: ModelSettings = { default: local, actions: { 'job-analyzer.match': cloud } };

    await saveModelSettings(storage, settings);

    await expect(loadModelSettings(storage)).resolves.toEqual(settings);
  });

  it('is empty when nothing was chosen', async () => {
    await expect(loadModelSettings(memoryStorage())).resolves.toEqual(EMPTY_MODEL_SETTINGS);
  });

  it('turns the single model of earlier versions into the local default', async () => {
    const storage = memoryStorage({ 'settings.model': 'qwen3:8b' });

    await expect(loadModelSettings(storage)).resolves.toEqual({ default: local, actions: {} });
  });

  it('prefers the new settings over the old single model', async () => {
    const storage = memoryStorage({
      'settings.model': 'llama3.2:3b',
      'settings.models': { version: 1, default: local, actions: {} },
    });

    await expect(loadModelSettings(storage)).resolves.toMatchObject({ default: local });
  });

  it.each([
    42,
    { version: 1, default: { provider: 'gemini', model: 'x' }, actions: {} },
    { version: 1, default: null, actions: { 'job-analyzer.unknown': local } },
  ])('drops a corrupted value %j instead of guessing', async (value) => {
    await expect(loadModelSettings(memoryStorage({ 'settings.models': value }))).resolves.toEqual(EMPTY_MODEL_SETTINGS);
  });
});

describe('resolveModels', () => {
  it('uses an action’s own choice and the default for the rest', () => {
    expect(resolveModels({ default: local, actions: { 'job-analyzer.match': cloud } })).toEqual({
      'job-analyzer.extract': local,
      'job-analyzer.match': cloud,
      'job-analyzer.criteria': local,
    });
  });

  it('is null while any action has no model', () => {
    expect(resolveModels({ default: null, actions: { 'job-analyzer.match': cloud } })).toBeNull();
  });
});

describe('newChoice', () => {
  it.each([
    ['job-analyzer.extract', 'anthropic', { provider: 'anthropic', model: '', effort: 'low' }],
    ['job-analyzer.criteria', 'openai-compatible', { provider: 'openai-compatible', model: '', effort: 'low' }],
    ['job-analyzer.match', 'anthropic', { provider: 'anthropic', model: '' }],
    ['default', 'anthropic', { provider: 'anthropic', model: '' }],
    ['job-analyzer.extract', 'ollama', { provider: 'ollama', model: '' }],
  ] as const)('starts %s on %s as %j', (row, provider, expected) => {
    expect(newChoice(row, provider)).toEqual(expected);
  });
});
