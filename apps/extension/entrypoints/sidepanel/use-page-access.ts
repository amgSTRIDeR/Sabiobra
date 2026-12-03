import { useEffect, useState } from 'react';
import { probePageAccess, type ExecuteScript } from '@/utils/page-access';

export type PageAccess = 'checking' | 'granted' | 'denied';

const executeScript: ExecuteScript = (injection) => browser.scripting.executeScript(injection);

/** Tracks whether the active tab of this window can be read, as required by PROJECT.md §13. */
export function usePageAccess(): PageAccess {
  const [access, setAccess] = useState<PageAccess>('checking');

  useEffect(() => {
    let disposed = false;

    const refresh = async () => {
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      const granted = tab?.id !== undefined && (await probePageAccess(executeScript, tab.id));
      if (!disposed) setAccess(granted ? 'granted' : 'denied');
    };

    const onActivated = () => void refresh();
    const onUpdated = (_tabId: number, changeInfo: { status?: string }) => {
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
