/** The tabs of the side panel, in order (canvas page "Workspace"); Settings open from the header instead. */
export const APP_TABS = [
  { id: 'run', label: 'Run' },
  { id: 'profile', label: 'Profile' },
  { id: 'skills', label: 'Skills' },
  { id: 'library', label: 'Library' },
] as const;

export type AppTab = (typeof APP_TABS)[number]['id'];

/** What the panel shows: one of its tabs, or the settings (Model and Allowed sites). */
export type PanelView = AppTab | 'settings';
