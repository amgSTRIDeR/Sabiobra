import { describe, expect, it } from 'vitest';
import { accessView } from './access-view';

const known = new Map([
  [1, true],
  [2, false],
]);

describe('accessView', () => {
  it('shows the skills on a tab it can read and the way to give access on one it cannot', () => {
    expect(accessView({ status: 'granted', tabId: 3 }, known)).toBe('skills');
    expect(accessView({ status: 'denied', tabId: 3 }, known)).toBe('ask');
  });

  it('while a tab it has seen is checked again after a switch, shows what that tab had', () => {
    expect(accessView({ status: 'checking', tabId: 1, navigating: false }, known)).toBe('skills');
    expect(accessView({ status: 'checking', tabId: 2, navigating: false }, known)).toBe('ask');
  });

  it('shows nothing while a new tab or a new page is checked: what it had says nothing about it', () => {
    expect(accessView({ status: 'checking', tabId: 4, navigating: false }, known)).toBe('wait');
    expect(accessView({ status: 'checking', tabId: 1, navigating: true }, known)).toBe('wait');
    expect(accessView({ status: 'checking', tabId: null, navigating: false }, known)).toBe('wait');
  });
});
