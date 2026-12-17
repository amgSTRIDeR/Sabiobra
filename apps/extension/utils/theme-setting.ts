import { z } from '@sabiobra/contracts/zod';
import type { SettingsStorage } from './model-setting';

export const THEMES = ['graphite', 'day'] as const;
export type Theme = (typeof THEMES)[number];

export const THEME_KEY = 'settings.theme';

const themeSchema = z.enum(THEMES);

/** The side panel theme: Graphite (dark) until the user switches it (docs/design/side-panel.md). */
export async function loadTheme(storage: SettingsStorage): Promise<Theme> {
  // A corrupted value is safe to drop: the user only has to switch again.
  const parsed = themeSchema.safeParse((await storage.get(THEME_KEY))[THEME_KEY]);
  return parsed.success ? parsed.data : 'graphite';
}

export async function saveTheme(storage: SettingsStorage, theme: Theme): Promise<void> {
  await storage.set({ [THEME_KEY]: themeSchema.parse(theme) });
}
