import { describe, expect, it } from 'vitest';
import { SETTINGS_TABS, tabFromHash } from './settings-tab';

describe('tabFromHash', () => {
  it('opens the tab the address names, so a reload keeps it', () => {
    expect(tabFromHash('#profile')).toBe('profile');
    expect(tabFromHash('#sites')).toBe('sites');
  });

  it.each([[''], ['#'], ['#unknown'], ['#Profile'], ['profile']])('opens the first tab for %j', (hash) => {
    expect(tabFromHash(hash)).toBe(SETTINGS_TABS[0].id);
  });

  it('lists the tabs in the order of the page', () => {
    expect(SETTINGS_TABS.map((tab) => tab.id)).toEqual(['model', 'profile', 'skills', 'library', 'sites']);
  });
});
