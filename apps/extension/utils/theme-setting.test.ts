import { describe, expect, it } from 'vitest';
import type { SettingsStorage } from './model-setting';
import { loadTheme, saveTheme, THEME_KEY } from './theme-setting';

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

describe('the panel theme', () => {
  it('is Graphite until the user switches it', async () => {
    await expect(loadTheme(memoryStorage())).resolves.toBe('graphite');
  });

  it('round-trips', async () => {
    const storage = memoryStorage();

    await saveTheme(storage, 'day');

    await expect(loadTheme(storage)).resolves.toBe('day');
  });

  it('falls back to Graphite for a corrupted value', async () => {
    await expect(loadTheme(memoryStorage({ [THEME_KEY]: 'neon' }))).resolves.toBe('graphite');
  });
});
