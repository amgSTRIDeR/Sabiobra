import { describe, expect, it, vi } from 'vitest';
import {
  accessIndicator,
  probePageAccess,
  SELECTION_MESSAGE,
  selectionFromMessage,
  watchSelection,
  type ExecuteScript,
} from './page-access';

describe('probePageAccess', () => {
  it('reports access when the probe runs in the tab', async () => {
    const executeScript = vi.fn<ExecuteScript>().mockResolvedValue([{ result: true }]);

    await expect(probePageAccess(executeScript, 42)).resolves.toBe(true);
    expect(executeScript).toHaveBeenCalledWith({ target: { tabId: 42 }, func: expect.any(Function) });
  });

  it('reports no access when Chrome refuses the injection', async () => {
    const executeScript = vi.fn<ExecuteScript>().mockRejectedValue(new Error('Cannot access contents of the page.'));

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

describe('watchSelection', () => {
  it('reports whether text is selected now', async () => {
    const executeScript = vi.fn<ExecuteScript>().mockResolvedValue([{ result: true }]);

    await expect(watchSelection(executeScript, 42)).resolves.toBe(true);
    expect(executeScript).toHaveBeenCalledWith({ target: { tabId: 42 }, func: expect.any(Function) });
  });

  it('then tells the panel when the selection changes, once per change, with a yes or no only', async () => {
    vi.useFakeTimers();
    let text = '';
    const sendMessage = vi.fn().mockResolvedValue(undefined);
    const page = new EventTarget();
    vi.stubGlobal('document', page);
    vi.stubGlobal('getSelection', () => ({ toString: () => text }));
    vi.stubGlobal('chrome', { runtime: { sendMessage } });
    let injected: (() => boolean) | undefined;
    await watchSelection(async ({ func }) => {
      injected = func;
      return [{ result: func() }];
    }, 42);

    text = 'Senior Go engineer';
    page.dispatchEvent(new Event('selectionchange'));
    page.dispatchEvent(new Event('selectionchange'));
    await vi.runAllTimersAsync();
    // A second injection on the same page adds no second listener.
    injected?.();
    text = ' ';
    page.dispatchEvent(new Event('selectionchange'));
    await vi.runAllTimersAsync();

    expect(sendMessage.mock.calls).toEqual([
      [{ type: SELECTION_MESSAGE, selected: true }],
      [{ type: SELECTION_MESSAGE, selected: false }],
    ]);
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('reports no selection when the tab cannot be read', async () => {
    const executeScript = vi.fn<ExecuteScript>().mockRejectedValue(new Error('Cannot access contents of the page.'));

    await expect(watchSelection(executeScript, 42)).resolves.toBe(false);
  });
});

describe('selectionFromMessage', () => {
  it('reads the yes or no of a selection message and ignores anything else', () => {
    expect(selectionFromMessage({ type: SELECTION_MESSAGE, selected: true })).toBe(true);
    expect(selectionFromMessage({ type: SELECTION_MESSAGE, selected: false })).toBe(false);
    expect(selectionFromMessage({ type: SELECTION_MESSAGE, selected: 'yes' })).toBeNull();
    expect(selectionFromMessage({ type: 'other', selected: true })).toBeNull();
    expect(selectionFromMessage(null)).toBeNull();
  });
});
