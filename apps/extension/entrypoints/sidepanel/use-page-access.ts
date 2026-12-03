import { useEffect, useState } from 'react';
import { probePageAccess, type ExecuteScript } from '@/utils/page-access';

export type PageAccess = 'checking' | 'granted' | 'denied';

const executeScript: ExecuteScript = (injection) => browser.scripting.executeScript(injection);

/** Tracks whether the active tab of this window can be read, as required by PROJECT.md §13. */
export function usePageAccess(): PageAccess {
  const [access, setAccess] = useState<PageAccess>('checking');

  useEffect(() => {
    let disposed = false;
    let probedTabId: number | undefined;

    const refresh = async () => {
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      probedTabId = tab?.id;
      const granted = tab?.id !== undefined && (await probePageAccess(executeScript, tab.id));
      if (!disposed) setAccess(granted ? 'granted' : 'denied');
    };

    // A previous answer must not outlive its page: the Side Panel reads the page as soon as
    // access is granted, so a stale `granted` would read a page it has no access to.
    const onActivated = () => {
      setAccess('checking');
      void refresh();
    };
    const onUpdated = (tabId: number, changeInfo: { status?: string }) => {
      if (changeInfo.status === 'loading' && tabId === probedTabId) setAccess('checking');
      if (changeInfo.status === 'complete') void refresh();
    };
    // Fires after Chrome grants activeTab for the clicked tab.
    const onActionClicked = () => void refresh();

    browser.tabs.onActivated.addListener(onActivated);
    browser.tabs.onUpdated.addListener(onUpdated);
    browser.action.onClicked.addListener(onActionClicked);
    void refresh();

    return () => {
      disposed = true;
      browser.tabs.onActivated.removeListener(onActivated);
      browser.tabs.onUpdated.removeListener(onUpdated);
      browser.action.onClicked.removeListener(onActionClicked);
    };
  }, []);

  return access;
}
