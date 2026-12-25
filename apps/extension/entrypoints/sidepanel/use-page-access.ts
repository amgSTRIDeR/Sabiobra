import { useEffect, useState } from 'react';
import { probePageAccess, selectionFromMessage, watchSelection, type ExecuteScript } from '@/utils/page-access';
import { ALL_SITES, sitePattern } from '@/utils/site-access';

export type PageAccess =
  /** `navigating`: the tab is loading another page, so what it had before says nothing. */
  | { status: 'checking'; tabId: number | null; navigating: boolean }
  | { status: 'denied'; tabId: number | null }
  /**
   * `site` is the origin pattern that can be allowed for good, or null when it cannot (http, protected
   * pages); `allowed` says whether it already is, so reading needs no click on the icon (ADR 0005).
   */
  | {
      status: 'granted';
      tabId: number;
      site: string | null;
      allowed: boolean;
      /** Allowed through the grant of all sites, which cannot drop one site. */
      everywhere: boolean;
    };

const executeScript: ExecuteScript = (injection) => browser.scripting.executeScript(injection);

/** Tracks whether the active tab of this window can be read, as required by PROJECT.md §13. */
export function usePageAccess(): PageAccess {
  const [access, setAccess] = useState<PageAccess>({ status: 'checking', tabId: null, navigating: false });

  useEffect(() => {
    let disposed = false;
    let probedTabId: number | undefined;

    const refresh = async () => {
      const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
      probedTabId = tab?.id;
      if (tab?.id === undefined || !(await probePageAccess(executeScript, tab.id))) {
        if (!disposed) setAccess({ status: 'denied', tabId: tab?.id ?? null });
        return;
      }
      // With access, through activeTab or a site grant, Chrome shows the tab's URL.
      const site = sitePattern(tab.url);
      const allowed = site !== null && (await browser.permissions.contains({ origins: [site] }));
      const everywhere = allowed && (await browser.permissions.contains({ origins: [ALL_SITES] }));
      if (!disposed) setAccess({ status: 'granted', tabId: tab.id, site, allowed, everywhere });
    };

    // A previous answer must not outlive its page: the Side Panel reads the page as soon as
    // access is granted, so a stale `granted` would read a page it has no access to.
    const onActivated = ({ tabId }: { tabId: number }) => {
      setAccess({ status: 'checking', tabId, navigating: false });
      void refresh();
    };
    const onUpdated = (tabId: number, changeInfo: { status?: string }) => {
      if (changeInfo.status === 'loading' && tabId === probedTabId) setAccess({ status: 'checking', tabId, navigating: true });
      if (changeInfo.status === 'complete') void refresh();
    };
    // Fires after Chrome grants activeTab for the clicked tab, by the icon or the shortcut.
    const onActionClicked = () => void refresh();
    // A site allowed from this panel or revoked in the settings.
    const onPermissions = () => void refresh();

    browser.tabs.onActivated.addListener(onActivated);
    browser.tabs.onUpdated.addListener(onUpdated);
    browser.action.onClicked.addListener(onActionClicked);
    browser.permissions.onAdded.addListener(onPermissions);
    browser.permissions.onRemoved.addListener(onPermissions);
    void refresh();

    return () => {
      disposed = true;
      browser.tabs.onActivated.removeListener(onActivated);
      browser.tabs.onUpdated.removeListener(onUpdated);
      browser.action.onClicked.removeListener(onActionClicked);
      browser.permissions.onAdded.removeListener(onPermissions);
      browser.permissions.onRemoved.removeListener(onPermissions);
    };
  }, []);

  return access;
}

/** The keyboard shortcut that opens the panel with access to the tab, if the user kept one. */
export function useActionShortcut(): string | null {
  const [shortcut, setShortcut] = useState<string | null>(null);
  useEffect(() => {
    void browser.commands.getAll().then((commands) => {
      const action = commands.find((command) => command.name === '_execute_action');
      setShortcut(action?.shortcut ? action.shortcut : null);
    });
  }, []);
  return shortcut;
}

/**
 * Whether text is selected in the readable tab, for "Runs on" above the skills. Chrome tells the
 * panel nothing about selections, so the tab gets a small listener that sends a yes or no when the
 * selection changes. The tab is also asked again when a page loads, the pointer comes into the
 * panel or the panel is shown, for pages where the listener is not there yet.
 */
export function useSelectionHint(tabId: number | null): boolean {
  const [selected, setSelected] = useState(false);
  useEffect(() => {
    setSelected(false);
    if (tabId === null) return;
    let disposed = false;
    const probe = () => {
      void watchSelection(executeScript, tabId).then((found) => {
        if (!disposed) setSelected(found);
      });
    };
    // The page says at once when its selection changes; the probes below catch what it cannot, such as a new page.
    const onMessage = (message: unknown, sender: { tab?: { id?: number } }) => {
      const found = selectionFromMessage(message);
      if (found !== null && sender.tab?.id === tabId) setSelected(found);
    };
    const onUpdated = (id: number, change: { status?: string }) => {
      if (id === tabId && change.status === 'complete') probe();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') probe();
    };
    probe();
    browser.runtime.onMessage.addListener(onMessage);
    browser.tabs.onUpdated.addListener(onUpdated);
    document.documentElement.addEventListener('pointerenter', probe);
    window.addEventListener('focus', probe);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      disposed = true;
      browser.runtime.onMessage.removeListener(onMessage);
      browser.tabs.onUpdated.removeListener(onUpdated);
      document.documentElement.removeEventListener('pointerenter', probe);
      window.removeEventListener('focus', probe);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [tabId]);
  return selected;
}
