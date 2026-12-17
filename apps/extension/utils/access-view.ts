/** What the panel can tell about the tab while it checks access again. */
export type AccessCheck =
  { status: 'checking'; tabId: number | null; navigating: boolean } | { status: 'denied' | 'granted'; tabId: number | null };

/**
 * What the panel shows for the tab's access (docs/design/side-panel.md): the skills, the way to give
 * access, or nothing while a new tab or a new page is checked. `known` holds whether each tab seen in
 * this panel could be read; a tab switched back to shows that at once, so neither part flashes.
 */
export function accessView(access: AccessCheck, known: ReadonlyMap<number, boolean>): 'skills' | 'ask' | 'wait' {
  if (access.status !== 'checking') return access.status === 'granted' ? 'skills' : 'ask';
  if (access.navigating || access.tabId === null) return 'wait';
  const readable = known.get(access.tabId);
  return readable === undefined ? 'wait' : readable ? 'skills' : 'ask';
}
