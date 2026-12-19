// Opening a custom select and finding its options, for reading a form and for filling it (ADR 0010).
import { type InspectedForm, queryAllDeep } from './form-inspect';

const OPEN_WAIT_MS = 1_500;
const POLL_MS = 25;

/** The list a field opened: the one it names with aria-controls or aria-owns, else a list that was not shown before. */
export function openedList(element: HTMLElement, document: Document, before: ReadonlySet<Element>): Element | null {
  for (const attribute of ['aria-controls', 'aria-owns']) {
    const id = element.getAttribute(attribute);
    const root = element.getRootNode() as Document | ShadowRoot;
    const named = id ? (('getElementById' in root ? root.getElementById(id) : null) ?? document.getElementById(id)) : null;
    if (named && isShown(named) && named.querySelector('[role="option"]')) return named;
  }
  const lists = shownLists(document).filter((list) => !before.has(list) && list.querySelector('[role="option"]'));
  return lists.at(-1) ?? null;
}

export function shownLists(document: Document): Element[] {
  // Lists a page draws in an open shadow root count too.
  return queryAllDeep(document, '[role="listbox"]').filter(isShown);
}

/** The option whose text is the value, else the one option that starts with it as a word ("No" for "No, I will not"). */
export function optionFor(list: Element, value: string): HTMLElement | null {
  const wanted = normalized(value);
  const options = [...list.querySelectorAll<HTMLElement>('[role="option"]')].filter(
    (option) => isShown(option) && option.getAttribute('aria-disabled') !== 'true',
  );
  const whole = options.filter((option) => normalized(option.textContent ?? '') === wanted);
  if (whole.length === 1) return whole[0] ?? null;
  const starting = options.filter((option) => {
    const text = normalized(option.textContent ?? '');
    return text.startsWith(wanted) && !/[a-z0-9]/.test(text.charAt(wanted.length));
  });
  return starting.length === 1 ? (starting[0] ?? null) : null;
}

/** The events of a press, which many custom selects open on instead of a click. */
export function press(element: HTMLElement, view: Window & typeof globalThis): void {
  const init = { bubbles: true, cancelable: true, button: 0 };
  element.dispatchEvent(new view.MouseEvent('mousedown', init));
  element.dispatchEvent(new view.MouseEvent('mouseup', init));
}

export function isShown(element: Element): boolean {
  const view = element.ownerDocument.defaultView;
  if (!view) return false;
  for (let node: Element | null = element; node; node = node.parentElement) {
    if (node.hasAttribute('hidden') || view.getComputedStyle(node).display === 'none') return false;
  }
  return true;
}

export const normalized = (text: string) =>
  text
    .replace(/[\s\u200b]+/g, ' ')
    .trim()
    .toLowerCase();

export async function waitFor<T>(find: () => T | null, timeoutMs = OPEN_WAIT_MS): Promise<T | null> {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const found = find();
    if (found !== null || Date.now() >= end) return found;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

const MAX_OPTIONS = 200;

/**
 * Reads the options of each custom select drawn without a native control (ADR 0010): opens it with a
 * press, as a person would, copies the text of its options and closes it with Escape, or with a
 * second press when Escape does not close it. Nothing is chosen and nothing is typed. An autocomplete
 * input (Material UI Autocomplete) is opened the same way, since many show their whole list so; one
 * whose list is longer than can be read, or does not open, is left for typing.
 */
export async function readComboboxOptions(inspected: InspectedForm, { waitMs = 800 } = {}): Promise<void> {
  for (const field of inspected.inspection.fields) {
    // A dropdown that holds its options was read without opening it.
    if (field.kind !== 'combobox' || field.unsupported !== null || field.options.length > 0) continue;
    const element = inspected.elements.get(field.id)?.[0];
    const view = element?.ownerDocument.defaultView;
    if (!element || !view) continue;
    const typed = element.localName === 'input';
    const document = element.ownerDocument;
    const before = new Set(shownLists(document));

    press(element, view);
    const list = await waitFor(() => openedList(element, document, before), waitMs);
    if (!list) continue;
    const texts = [...list.querySelectorAll('[role="option"]')]
      .filter(isShown)
      .map((option) => (option.textContent ?? '').replace(/[\s\u200b]+/g, ' ').trim())
      .filter((text) => text !== '');
    // An input finds any option by typing, so a part of its list would only narrow the choice.
    if (!typed || texts.length <= MAX_OPTIONS) {
      field.options = texts.slice(0, MAX_OPTIONS).map((text) => ({ value: text.slice(0, 200), label: text.slice(0, 200) }));
    }

    await closeList(element, list, view);
  }
}

async function closeList(element: HTMLElement, list: Element, view: Window & typeof globalThis): Promise<void> {
  const escapeKey = () => new view.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  const focused = element.ownerDocument.activeElement;
  if (focused && focused !== element) focused.dispatchEvent(escapeKey());
  element.dispatchEvent(escapeKey());
  const gone = () => (list.isConnected && isShown(list) ? null : true);
  if (await waitFor(gone, 300)) return;
  press(element, view);
  await waitFor(gone, 300);
}
