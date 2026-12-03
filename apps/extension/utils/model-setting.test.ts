import { describe, expect, it } from 'vitest';
import { loadSelectedModel, saveSelectedModel, type SettingsStorage } from './model-setting';

function memoryStorage(initial: Record<string, unknown> = {}): SettingsStorage & { data: Record<string, unknown> } {
  const data = { ...initial };
  return {
    data,
    get: async (key) => ({ [key]: data[key] }),
    set: async (items) => {
      Object.assign(data, items);
    },
  };
}

describe('model setting', () => {
  it('round-trips the selected model', async () => {
    const storage = memoryStorage();

    await saveSelectedModel(storage, 'qwen3:8b');

    await expect(loadSelectedModel(storage)).resolves.toBe('qwen3:8b');
  });

  it('returns null when nothing was selected', async () => {
    await expect(loadSelectedModel(memoryStorage())).resolves.toBeNull();
  });

  it.each([42, '', { name: 'qwen3:8b' }])('treats a corrupted stored value %j as not selected', async (value) => {
    await expect(loadSelectedModel(memoryStorage({ 'settings.model': value }))).resolves.toBeNull();
  });
});
