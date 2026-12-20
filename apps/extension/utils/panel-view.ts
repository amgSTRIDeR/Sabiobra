/**
 * The tabs of the side panel, in order (canvas page "Workspace"); Settings are the last. Skills are
 * created, edited and deleted on Run, so there is no Skills tab (ADR 0011).
 */
export const APP_TABS = [
  { id: 'run', label: 'Run' },
  { id: 'profile', label: 'Profile' },
  { id: 'library', label: 'Library' },
  { id: 'settings', label: 'Settings' },
] as const;

export type AppTab = (typeof APP_TABS)[number]['id'];

/** What the panel shows: one of its tabs, or a skill's screen opened from Run. */
export type PanelView = AppTab | 'skill';

/** The tab shown as selected: a skill's screen belongs to Run. */
export function tabOf(view: PanelView): AppTab {
  return view === 'skill' ? 'run' : view;
}
