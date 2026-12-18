import type { FieldOutcome, FormFieldKind, FormFillRequest, FormFillResult, FormFillWrite } from '@sabiobra/contracts';
import { type Control, type InspectedForm, isUsable } from './form-inspect';

interface RegisteredField {
  kind: FormFieldKind;
  elements: HTMLElement[];
  /** Tag and type of each element, to notice a field that became another one. */
  shape: string;
  /** The state at inspection. It stays in the page and is only compared, never sent. */
  state: string;
  filled: boolean;
  options: ReadonlySet<string>;
}

/** The fields of one inspection, kept in the page script's isolated world until the next one. */
export interface FormRegistry {
  revision: string;
  fields: ReadonlyMap<string, RegisteredField>;
}

/** Keeps the supported fields of an inspection; unsupported ones are never written, so not kept. */
export function registerForm(inspected: InspectedForm, revision: string): FormRegistry {
  const fields = new Map<string, RegisteredField>();
  for (const field of inspected.inspection.fields) {
    const elements = inspected.elements.get(field.id);
    if (field.unsupported !== null || field.filled === null || !elements) continue;
    fields.set(field.id, {
      kind: field.kind,
      elements,
      shape: shapeOf(elements),
      state: stateOf(elements),
      filled: field.filled,
      options: new Set(field.options.map((option) => option.value)),
    });
  }
  return { revision, fields };
}

/**
 * Writes the approved values (PROJECT.md §10.6): checks every write first, then that the page is still
 * as inspected, and only then writes, each through the native setter with the events a site listens
 * to, or for a custom select by choosing its option, and reads it back. Any doubt before the first
 * write leaves the whole page untouched.
 */
export async function fillForm(registry: FormRegistry | undefined, request: FormFillRequest): Promise<FormFillResult> {
  if (!registry || registry.revision !== request.revision) return { status: 'page_changed' };

  const targets: Array<[FormFillWrite, RegisteredField]> = [];
  for (const write of request.writes) {
    const field = registry.fields.get(write.fieldId);
    if (!field || !allows(field, write)) return { status: 'invalid' };
    targets.push([write, field]);
  }

  for (const [, field] of targets) {
    const unchanged = field.elements.every(
      (element) =>
        element.isConnected && element.ownerDocument.defaultView !== null && isUsable(element, element.ownerDocument.defaultView),
    );
    if (!unchanged || shapeOf(field.elements) !== field.shape || stateOf(field.elements) !== field.state) {
      return { status: 'page_changed' };
    }
  }

  const outcomes: Array<{ fieldId: string; outcome: FieldOutcome }> = [];
  // One at a time: a custom select opens a list that another one would close.
  for (const [write, field] of targets) {
    const outcome = field.kind === 'combobox' ? await chooseIn(field, write.value) : writeField(field, write.value);
    outcomes.push({ fieldId: write.fieldId, outcome });
  }
  return { status: 'done', outcomes };
}

function allows(field: RegisteredField, write: FormFillWrite): boolean {
  if (field.filled && !write.overwrite) return false;
  switch (field.kind) {
    case 'select':
    case 'radio-group':
      return field.options.has(write.value);
    case 'checkbox':
      return write.value === 'checked';
    case 'checkbox-group':
      return false;
    case 'combobox':
      return write.value.trim() !== '';
    default:
      return true;
  }
}

function writeField(field: RegisteredField, value: string): FieldOutcome {
  if (field.kind === 'radio-group' || field.kind === 'checkbox') {
    const target = field.elements.find((element) => field.kind === 'checkbox' || (element as HTMLInputElement).value === value) as
      | HTMLInputElement
      | undefined;
    if (!target) return 'not_verified';
    // A click is how the page itself sees a choice change: it sets the state and fires click, input
    // and change, which a controlled radio or checkbox needs. A checked one is left alone.
    if (!target.checked) target.click();
    return target.checked ? 'filled' : 'not_verified';
  }

  const element = field.elements[0] as Control | undefined;
  const view = element?.ownerDocument.defaultView;
  if (!element || !view) return 'not_verified';
  setNativeValue(element, value);
  element.dispatchEvent(new view.Event('input', { bubbles: true }));
  element.dispatchEvent(new view.Event('change', { bubbles: true }));
  return element.value === value ? 'filled' : 'not_verified';
}

/**
 * Sets `value` through the setter of the element's prototype. Frameworks such as React put a setter
 * on the element itself to track changes; going past it makes the following input event count.
 */
function setNativeValue(element: Control, value: string): void {
  for (let proto = Object.getPrototypeOf(element); proto; proto = Object.getPrototypeOf(proto)) {
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) {
      setter.call(element, value);
      return;
    }
  }
}

function shapeOf(elements: HTMLElement[]): string {
  return elements.map((element) => `${element.localName}:${'type' in element ? element.type : ''}`).join('|');
}

function stateOf(elements: HTMLElement[]): string {
  return JSON.stringify(
    elements.map((element) =>
      element.localName === 'input' && ['radio', 'checkbox'].includes((element as HTMLInputElement).type)
        ? (element as HTMLInputElement).checked
        : element.localName === 'select'
          ? [...(element as HTMLSelectElement).selectedOptions].map((option) => option.value)
          : 'value' in element
            ? (element as Control).value
            : (element.textContent ?? ''),
    ),
  );
}

const OPEN_WAIT_MS = 1_500;
const POLL_MS = 25;

/**
 * Chooses an option of a custom select or an autocomplete (ADR 0010): opens it as a person would, by
 * pressing it or by typing the value, waits for its list, and clicks the one option that says the
 * value. Only the field itself and the options of the list it opened are clicked; a list that was
 * open before is never touched. Without such an option the field is put back and the list closed.
 */
async function chooseIn(field: RegisteredField, value: string): Promise<FieldOutcome> {
  const element = field.elements[0];
  const view = element?.ownerDocument.defaultView;
  if (!element || !view) return 'not_verified';
  const document = element.ownerDocument;
  const before = new Set(shownLists(document));
  const typed = element.localName === 'input';

  if (typed) {
    element.focus();
    setNativeValue(element as Control, value);
    element.dispatchEvent(new view.Event('input', { bubbles: true }));
  } else {
    press(element, view);
  }
  let list = await waitFor(() => openedList(element, document, before));
  if (!list && !typed) {
    element.click();
    list = await waitFor(() => openedList(element, document, before));
  }

  const option = list ? optionFor(list, value) : null;
  if (!option) {
    if (typed) {
      setNativeValue(element as Control, '');
      element.dispatchEvent(new view.Event('input', { bubbles: true }));
    }
    element.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return 'not_verified';
  }

  const chosen = normalized(option.textContent ?? '');
  press(option, view);
  option.click();
  // A framework shows the choice after its next render.
  const shown = await waitFor(() => {
    const now = normalized(typed ? (element as Control).value : (element.textContent ?? ''));
    return now.includes(chosen) ? true : null;
  }, 300);
  return shown ? 'filled' : 'not_verified';
}

/** The list a field opened: the one it names with aria-controls or aria-owns, else a list that was not shown before. */
function openedList(element: HTMLElement, document: Document, before: ReadonlySet<Element>): Element | null {
  for (const attribute of ['aria-controls', 'aria-owns']) {
    const id = element.getAttribute(attribute);
    const named = id ? document.getElementById(id) : null;
    if (named && isShown(named) && named.querySelector('[role="option"]')) return named;
  }
  const lists = shownLists(document).filter((list) => !before.has(list) && list.querySelector('[role="option"]'));
  return lists.at(-1) ?? null;
}

function shownLists(document: Document): Element[] {
  return [...document.querySelectorAll('[role="listbox"]')].filter(isShown);
}

/** The option whose text is the value, else the one option that starts with it as a word ("No" for "No, I will not"). */
function optionFor(list: Element, value: string): HTMLElement | null {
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
function press(element: HTMLElement, view: Window & typeof globalThis): void {
  const init = { bubbles: true, cancelable: true, button: 0 };
  element.dispatchEvent(new view.MouseEvent('mousedown', init));
  element.dispatchEvent(new view.MouseEvent('mouseup', init));
}

function isShown(element: Element): boolean {
  const view = element.ownerDocument.defaultView;
  if (!view) return false;
  for (let node: Element | null = element; node; node = node.parentElement) {
    if (node.hasAttribute('hidden') || view.getComputedStyle(node).display === 'none') return false;
  }
  return true;
}

const normalized = (text: string) =>
  text
    .replace(/[\s\u200b]+/g, ' ')
    .trim()
    .toLowerCase();

async function waitFor<T>(find: () => T | null, timeoutMs = OPEN_WAIT_MS): Promise<T | null> {
  const end = Date.now() + timeoutMs;
  for (;;) {
    const found = find();
    if (found !== null || Date.now() >= end) return found;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}
