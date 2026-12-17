/** The tabs of the settings in the side panel, in order (canvas page "Settings", variant B). */
export const SETTINGS_TABS = [
  { id: 'model', label: 'Model' },
  { id: 'profile', label: 'Profile' },
  { id: 'skills', label: 'Skills' },
  { id: 'library', label: 'Library' },
  { id: 'sites', label: 'Allowed sites' },
] as const;

export type SettingsTab = (typeof SETTINGS_TABS)[number]['id'];
