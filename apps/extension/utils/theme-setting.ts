import { z } from '@sabiobra/contracts/zod';
import type { SettingsStorage } from './model-setting';

/** The user's choice: the system's colours, Graphite (dark) or Day (light). */
export const THEMES = ['system', 'graphite', 'day'] as const;
export type ThemeChoice = (typeof THEMES)[number];
/** The theme on the page: the choice, with "system" resolved. */
export type Theme = Exclude<ThemeChoice, 'system'>;

export const THEME_KEY = 'settings.theme';

const themeSchema = z.enum(THEMES);

/** The side panel theme: the system's until the user chooses one (docs/design/side-panel.md). */
export async function loadTheme(storage: SettingsStorage): Promise<ThemeChoice> {
  // A corrupted value is safe to drop: the user only has to choose again.
  const parsed = themeSchema.safeParse((await storage.get(THEME_KEY))[THEME_KEY]);
  return parsed.success ? parsed.data : 'system';
}

export async function saveTheme(storage: SettingsStorage, theme: ThemeChoice): Promise<void> {
  await storage.set({ [THEME_KEY]: themeSchema.parse(theme) });
}

/** The theme to show for a choice, given whether the system prefers dark colours. */
export function appliedTheme(choice: ThemeChoice, systemDark: boolean): Theme {
  if (choice !== 'system') return choice;
  return systemDark ? 'graphite' : 'day';
}
