import { useEffect } from 'react';

export interface PageTarget {
  tabId: number;
  windowId: number;
}

/**
 * Calls `onChange` when the page a result belongs to is no longer the one shown:
 * another tab is activated in this window, or the tab navigates, reloads or closes.
 */
export function usePageChange(target: PageTarget | null, onChange: () => void): void {
  useEffect(() => {
    if (target === null) return;

    const onActivated = ({ windowId }: { windowId: number }) => {
      if (windowId === target.windowId) onChange();
    };
    // `status: 'loading'` is reported without host permissions, unlike the new URL.
    const onUpdated = (tabId: number, changeInfo: { status?: string }) => {
      if (tabId === target.tabId && changeInfo.status === 'loading') onChange();
    };
    const onRemoved = (tabId: number) => {
      if (tabId === target.tabId) onChange();
    };

    browser.tabs.onActivated.addListener(onActivated);
    browser.tabs.onUpdated.addListener(onUpdated);
    browser.tabs.onRemoved.addListener(onRemoved);
    return () => {
      browser.tabs.onActivated.removeListener(onActivated);
      browser.tabs.onUpdated.removeListener(onUpdated);
      browser.tabs.onRemoved.removeListener(onRemoved);
    };
  }, [target, onChange]);
}
