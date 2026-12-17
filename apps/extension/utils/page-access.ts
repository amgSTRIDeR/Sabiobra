export type ExecuteScript = (injection: {
  target: { tabId: number };
  func: () => boolean;
}) => Promise<Array<{ result?: unknown }>>;

/**
 * Chrome has no API to ask whether activeTab is granted for a tab, and the tab URL is
 * hidden without access. Injecting a no-op is the same operation as reading the page,
 * so the answer matches what "Read page" will do.
 */
export async function probePageAccess(executeScript: ExecuteScript, tabId: number): Promise<boolean> {
  try {
    const [injection] = await executeScript({ target: { tabId }, func: () => true });
    return injection?.result === true;
  } catch {
    // Every refusal (no grant, protected page, closed tab) means the tab cannot be read.
    return false;
  }
}

export function accessIndicator(hasAccess: boolean): { badgeText: string; title: string } {
  return hasAccess
    ? { badgeText: '✓', title: 'Sabiobra can read this tab' }
    : { badgeText: '', title: 'Click to allow Sabiobra to read this tab' };
}

/**
 * Whether text is selected in the tab, for the hint above the skills. Only a yes or no leaves the
 * page; the run itself reads the selection and falls back to the whole page when it holds no text.
 */
export async function probeSelection(executeScript: ExecuteScript, tabId: number): Promise<boolean> {
  try {
    const [injection] = await executeScript({
      target: { tabId },
      func: () => (globalThis.getSelection()?.toString().trim() ?? '') !== '',
    });
    return injection?.result === true;
  } catch {
    // Without access to the tab the hint shows its default text (ADR 0005).
    return false;
  }
}
