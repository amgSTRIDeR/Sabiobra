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

/** The tooltip of the toolbar icon; there is no badge, which would cover the icon: the panel says it. */
export function accessTitle(hasAccess: boolean): string {
  return hasAccess ? 'Sabiobra can read this tab' : 'Click to allow Sabiobra to read this tab';
}

/** The message the page sends when its selection changes; it carries only a yes or no. */
export const SELECTION_MESSAGE = 'sabiobra.selection';

/**
 * Whether text is selected in the tab now; the page then tells the panel at once when the selection changes, so
 * "Runs on" follows it without waiting for the pointer to come back to the panel. The listener is
 * added once per page and sends only a yes or no, never the text.
 */
export async function watchSelection(executeScript: ExecuteScript, tabId: number): Promise<boolean> {
  try {
    const [injection] = await executeScript({ target: { tabId }, func: selectionWatcher });
    return injection?.result === true;
  } catch {
    // Without access to the tab "Runs on" shows the whole page (ADR 0005).
    return false;
  }
}

/** Runs in the page, so it uses nothing from outside its own body. */
function selectionWatcher(): boolean {
  const message = 'sabiobra.selection';
  const has = () => (globalThis.getSelection()?.toString().trim() ?? '') !== '';
  const page = globalThis as unknown as {
    __sabiobraSelection?: true;
    chrome: { runtime: { sendMessage: (message: unknown) => Promise<unknown> } };
  };
  if (page.__sabiobraSelection === undefined) {
    page.__sabiobraSelection = true;
    let last = has();
    let timer: ReturnType<typeof setTimeout> | undefined;
    document.addEventListener('selectionchange', () => {
      clearTimeout(timer);
      // A drag fires many changes; one message once it settles.
      timer = setTimeout(() => {
        const now = has();
        if (now === last) return;
        last = now;
        try {
          // Rejected when no panel is open to receive it, which is fine.
          page.chrome.runtime.sendMessage({ type: message, selected: now }).catch(() => undefined);
        } catch {
          // Thrown when the extension was reloaded and this page still has the old listener.
        }
      }, 80);
    });
  }
  return has();
}

/** The yes or no of a selection message, or null for any other message. */
export function selectionFromMessage(message: unknown): boolean | null {
  if (typeof message !== 'object' || message === null) return null;
  const { type, selected } = message as { type?: unknown; selected?: unknown };
  return type === SELECTION_MESSAGE && typeof selected === 'boolean' ? selected : null;
}
