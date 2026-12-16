import { accessIndicator, probePageAccess, type ExecuteScript } from '@/utils/page-access';
import { seedDefaultSkills } from '@/utils/skills';

export default defineBackground(() => {
  const executeScript: ExecuteScript = (injection) => browser.scripting.executeScript(injection);

  // Per-tab badge and tooltip on the toolbar icon show whether the tab can be read.
  async function refreshIndicator(tabId: number): Promise<void> {
    const { badgeText, title } = accessIndicator(await probePageAccess(executeScript, tabId));
    await Promise.all([browser.action.setBadgeText({ tabId, text: badgeText }), browser.action.setTitle({ tabId, title })]);
  }

  void browser.action.setBadgeBackgroundColor({ color: '#1a7f37' });

  // The shipped templates become the first skills; an update keeps the ones already saved.
  browser.runtime.onInstalled.addListener(() => void seedDefaultSkills(browser.storage.local));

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
});
