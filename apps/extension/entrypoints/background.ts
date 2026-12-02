export default defineBackground(() => {
  // The action has no popup: a click opens the Side Panel and grants activeTab.
  void browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
});
