import { describe, expect, it, vi } from 'vitest';
import { accessIndicator, probePageAccess, type ExecuteScript } from './page-access';

describe('probePageAccess', () => {
  it('reports access when the probe runs in the tab', async () => {
    const executeScript = vi.fn<ExecuteScript>().mockResolvedValue([{ result: true }]);

    await expect(probePageAccess(executeScript, 42)).resolves.toBe(true);
    expect(executeScript).toHaveBeenCalledWith({ target: { tabId: 42 }, func: expect.any(Function) });
  });

  it('reports no access when Chrome refuses the injection', async () => {
    const executeScript = vi
      .fn<ExecuteScript>()
      .mockRejectedValue(new Error('Cannot access contents of the page.'));

    await expect(probePageAccess(executeScript, 42)).resolves.toBe(false);
  });

  it('reports no access when the probe returns no result', async () => {
    const executeScript = vi.fn<ExecuteScript>().mockResolvedValue([]);

    await expect(probePageAccess(executeScript, 42)).resolves.toBe(false);
  });
});

describe('accessIndicator', () => {
  it('marks a readable tab on the toolbar icon', () => {
    expect(accessIndicator(true)).toEqual({ badgeText: '✓', title: 'Sabiobra can read this tab' });
  });

  it('shows no badge and explains how to grant access otherwise', () => {
    expect(accessIndicator(false)).toEqual({
      badgeText: '',
      title: 'Click to allow Sabiobra to read this tab',
    });
  });
});
