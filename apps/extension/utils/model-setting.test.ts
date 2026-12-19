import { describe, expect, it } from 'vitest';
import { loadModel, saveModel, stepModels, type SettingsStorage } from './model-setting';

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

const haiku = { provider: 'anthropic' as const, model: 'claude-haiku-5-5' };
const sonnet = { provider: 'anthropic' as const, model: 'claude-sonnet-5-5' };
const local = { provider: 'ollama', model: 'qwen3:8b' };

describe('the one model', () => {
  it('round-trips', async () => {
    const storage = memoryStorage();

    await saveModel(storage, haiku);

    await expect(loadModel(storage)).resolves.toEqual(haiku);
  });

  it('is null when nothing was chosen', async () => {
    await expect(loadModel(memoryStorage())).resolves.toBeNull();
  });

  it('refuses to save a model of a provider the extension does not offer', async () => {
    await expect(saveModel(memoryStorage(), { provider: 'openai-compatible', model: 'gpt-5-mini' })).rejects.toThrow();
  });

  it('refuses to save an effort, which code sets per step', async () => {
    await expect(saveModel(memoryStorage(), { ...haiku, effort: 'high' })).rejects.toThrow();
  });

  it.each([
    [
      'the default when it is a Claude model',
      { default: { ...sonnet, effort: 'low' }, actions: { 'job-analyzer.match': haiku } },
      sonnet,
    ],
    [
      'the first Claude step when the default is local',
      { default: local, actions: { 'job-analyzer.criteria': { ...haiku, effort: 'low' } } },
      haiku,
    ],
    ['nothing when every choice is local', { default: local, actions: {} }, null],
    [
      'nothing for an OpenAI-compatible choice',
      { default: { provider: 'openai-compatible', model: 'gpt-5-mini' }, actions: {} },
      null,
    ],
  ])('migrates per-step choices (ADR 0002) to %s', async (_case, actions, expected) => {
    const storage = memoryStorage({ 'settings.models': { version: 1, ...actions } });

    await expect(loadModel(storage)).resolves.toEqual(expected);
  });

  it('ignores the local model name stored before ADR 0002', async () => {
    await expect(loadModel(memoryStorage({ 'settings.model': 'qwen3:8b' }))).resolves.toBeNull();
  });

  it.each([42, { version: 2, model: { provider: 'gemini', model: 'x' } }, { version: 1, default: 'x', actions: {} }])(
    'drops a corrupted value %j instead of guessing',
    async (value) => {
      await expect(loadModel(memoryStorage({ 'settings.models': value }))).resolves.toBeNull();
    },
  );
});

describe('stepModels', () => {
  it('runs every step on the one model with the effort code sets for it', () => {
    expect(stepModels(haiku)).toEqual({
      'job-analyzer.extract': { ...haiku, effort: 'low' },
      'job-analyzer.match': haiku,
      'job-analyzer.criteria': { ...haiku, effort: 'low' },
      'cv-builder.tailor': haiku,
      'text-writer.write': haiku,
      'text-writer.letter': haiku,
      'text-writer.form': haiku,
      'text-writer.background': haiku,
    });
  });
});
