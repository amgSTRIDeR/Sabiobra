import { describe, expect, it } from 'vitest';
import type { SettingsStorage } from './model-setting';
import { appliedTheme, loadTheme, saveTheme, THEME_KEY } from './theme-setting';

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
  it('follows the system until the user chooses one', async () => {
    await expect(loadTheme(memoryStorage())).resolves.toBe('system');
  });

  it('round-trips each choice', async () => {
    const storage = memoryStorage();
    for (const theme of ['day', 'graphite', 'system'] as const) {
      await saveTheme(storage, theme);
      await expect(loadTheme(storage)).resolves.toBe(theme);
    }
  });

  it('falls back to the system for a corrupted value', async () => {
    await expect(loadTheme(memoryStorage({ [THEME_KEY]: 'neon' }))).resolves.toBe('system');
  });
});

describe('appliedTheme', () => {
  it('takes the system colours for "system" and keeps a chosen theme whatever the system says', () => {
    expect(appliedTheme('system', true)).toBe('graphite');
    expect(appliedTheme('system', false)).toBe('day');
    for (const dark of [true, false]) {
      expect(appliedTheme('graphite', dark)).toBe('graphite');
      expect(appliedTheme('day', dark)).toBe('day');
    }
  });
});
