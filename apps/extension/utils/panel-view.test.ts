import { describe, expect, it } from 'vitest';
import { APP_TABS, tabOf } from './panel-view';

describe('panel tabs', () => {
  // Skills are created, edited and deleted on Run (ADR 0011): there is no Skills tab.
  it('has Run, Profile, Library and Settings, in this order', () => {
    expect(APP_TABS.map((tab) => tab.label)).toEqual(['Run', 'Profile', 'Library', 'Settings']);
  });

  it('keeps Run selected while a skill is open from it', () => {
    expect(tabOf('skill')).toBe('run');
    expect(tabOf('library')).toBe('library');
  });
});
