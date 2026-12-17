/** The tabs of Options, in page order (docs/design: Settings, variant B). */
export const SETTINGS_TABS = [
  { id: 'model', label: 'Model' },
  { id: 'profile', label: 'Profile' },
  { id: 'skills', label: 'Skills' },
  { id: 'library', label: 'Library' },
  { id: 'sites', label: 'Sites' },
] as const;

export type SettingsTab = (typeof SETTINGS_TABS)[number]['id'];

/** The tab the address names (`#profile`), so that a reload keeps it; the first tab otherwise. */
export function tabFromHash(hash: string): SettingsTab {
  const id = hash.startsWith('#') ? hash.slice(1) : null;
  return SETTINGS_TABS.find((tab) => tab.id === id)?.id ?? SETTINGS_TABS[0].id;
}
