/** The tabs of the side panel, in order (canvas page "Workspace"); Settings are the last. */
export const APP_TABS = [
  { id: 'run', label: 'Run' },
  { id: 'profile', label: 'Profile' },
  { id: 'skills', label: 'Skills' },
  { id: 'library', label: 'Library' },
  { id: 'settings', label: 'Settings' },
] as const;

export type AppTab = (typeof APP_TABS)[number]['id'];

/** What the panel shows: one of its tabs. */
export type PanelView = AppTab;
