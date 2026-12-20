import { clearAttention, markedTabs, PANEL_PORT, showAttention, wantsAttention } from '@/utils/action-icon';
import { accessTitle, probePageAccess, type ExecuteScript } from '@/utils/page-access';
import { ensureProfiles } from '@/utils/profiles';
import { moveStoredCriteria } from '@/utils/skill-criteria';
import { seedDefaultSkills } from '@/utils/skills';

export default defineBackground(() => {
  const executeScript: ExecuteScript = (injection) => browser.scripting.executeScript(injection);
  // Open side panels, one per window at most; each holds a port while it is open.
  let openPanels = 0;

  // The tooltip of the toolbar icon says whether the tab can be read; while the panel is open on a
  // tab it cannot read, the icon also asks for a click (no badge: it covers the icon).
  async function refreshIndicator(tabId: number): Promise<void> {
    const hasAccess = await probePageAccess(executeScript, tabId);
    await browser.action.setTitle({ tabId, title: accessTitle(hasAccess) });
    if (wantsAttention({ panelOpen: openPanels > 0, hasAccess })) await showAttention(tabId);
    else await clearAttention(tabId);
  }

  async function refreshActiveTabs(): Promise<void> {
    const tabs = await browser.tabs.query({ active: true });
    await Promise.all(tabs.flatMap((tab) => (tab.id === undefined ? [] : [refreshIndicator(tab.id)])));
  }

  // The shipped templates become the first skills; an update keeps the ones already saved. The
  // profile's criteria then move into the skills that check fit, once (ADR 0011).
  browser.runtime.onInstalled.addListener(
    () =>
      void seedDefaultSkills(browser.storage.local)
        .then(() => moveStoredCriteria(browser.storage.local))
        // What the user has so far becomes the profile "Job search", in place (ADR 0011).
        .then(() => ensureProfiles(browser.storage.local)),
  );

  browser.runtime.onConnect.addListener((port) => {
    if (port.name !== PANEL_PORT) return;
    openPanels += 1;
    void refreshActiveTabs();
    port.onDisconnect.addListener(() => {
      openPanels -= 1;
      if (openPanels === 0) for (const tabId of markedTabs()) void clearAttention(tabId);
    });
  });

  // Handled here instead of `openPanelOnActionClick`: that path does not grant activeTab.
  // An action click grants activeTab for the clicked tab; clicking again with the panel
  // already open grants access to a newly visited tab.
  browser.action.onClicked.addListener((tab) => {
    // Must run synchronously in the click handler: sidePanel.open requires a user gesture.
    void browser.sidePanel.open({ windowId: tab.windowId });
    if (tab.id !== undefined) void refreshIndicator(tab.id);
  });

  browser.tabs.onActivated.addListener(({ tabId }) => void refreshIndicator(tabId));

  // A navigation can revoke activeTab, so re-check once the new page has loaded.
  browser.tabs.onUpdated.addListener((tabId, changeInfo) => {
    if (changeInfo.status === 'complete') void refreshIndicator(tabId);
  });

  // A site allowed from the panel or removed in the settings.
  browser.permissions.onAdded.addListener(() => void refreshActiveTabs());
  browser.permissions.onRemoved.addListener(() => void refreshActiveTabs());
});
