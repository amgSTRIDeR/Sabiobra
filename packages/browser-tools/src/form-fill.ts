import type { FieldOutcome, FormFieldKind, FormFillRequest, FormFillResult, FormFillWrite } from '@sabiobra/contracts';
import { isShown, normalized, openedList, optionFor, press, shownLists, waitFor } from './combobox';
import {
  type Control,
  choiceValue,
  dropdownOptions,
  dropdownValue,
  type InspectedForm,
  isChecked,
  isDropdown,
  isUsable,
} from './form-inspect';

interface RegisteredField {
  kind: FormFieldKind;
  elements: HTMLElement[];
  /** Tag and type of each element, to notice a field that became another one. */
  shape: string;
  /** The state at inspection. It stays in the page and is only compared, never sent. */
  state: string;
  filled: boolean;
  options: ReadonlySet<string>;
  /** A file input, which takes only an attached PDF. */
  file: boolean;
}

/** The fields of one inspection, kept in the page script's isolated world until the next one. */
export interface FormRegistry {
  revision: string;
  fields: ReadonlyMap<string, RegisteredField>;
  /** The first element of every field, those the app does not fill too: only to show it to the user. */
  places: ReadonlyMap<string, HTMLElement>;
}

/** Keeps the supported fields of an inspection; unsupported ones are never written, so not kept. */
export function registerForm(inspected: InspectedForm, revision: string): FormRegistry {
  const fields = new Map<string, RegisteredField>();
  const places = new Map<string, HTMLElement>();
  for (const field of inspected.inspection.fields) {
    const elements = inspected.elements.get(field.id);
    const first = elements?.[0];
    if (first) places.set(field.id, first);
    if (!elements) continue;
    // A file input is left to the user unless they approve a PDF for it (ADR 0010).
    const file = field.unsupported === 'file';
    if ((field.unsupported !== null && !file) || (field.filled === null && !file)) continue;
    fields.set(field.id, {
      kind: field.kind,
      elements,
      shape: shapeOf(elements),
      state: stateOf(elements),
      filled: field.filled ?? false,
      options: new Set(field.options.map((option) => option.value)),
      file,
    });
  }
  return { revision, fields, places };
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
    const outcome = write.file
      ? attachFile(field, write.file)
      : field.kind === 'combobox'
        ? field.elements[0] && isDropdown(field.elements[0])
          ? await chooseInDropdown(field.elements[0], write.value)
          : await chooseIn(field, write.value)
        : await writeField(field, write.value);
    outcomes.push({ fieldId: write.fieldId, outcome });
  }
  return { status: 'done', outcomes };
}

function allows(field: RegisteredField, write: FormFillWrite): boolean {
  if (field.filled && !write.overwrite) return false;
  if (field.file || write.file !== undefined) {
    return field.file && write.file !== undefined && write.value === write.file.name && /\.pdf$/i.test(write.file.name);
  }
  switch (field.kind) {
    case 'select':
    case 'radio-group':
      return field.options.has(write.value);
    case 'checkbox':
      return write.value === 'checked';
    case 'checkbox-group':
      return chosenPositions(write.value, field.elements.length) !== null;
    case 'combobox':
      // A dropdown lists all its options at inspection; a custom select may not.
      return field.elements[0] && isDropdown(field.elements[0]) ? field.options.has(write.value) : write.value.trim() !== '';
    default:
      return true;
  }
}

async function writeField(field: RegisteredField, value: string): Promise<FieldOutcome> {
  if (field.kind === 'checkbox-group') {
    const targets = (chosenPositions(value, field.elements.length) ?? []).flatMap((position) => field.elements[position] ?? []);
    // Ticks the chosen boxes the way a person would; a box already ticked is left alone, none is unticked.
    for (const target of targets) if (!isChecked(target)) target.click();
    return targets.length > 0 && (await settled(targets)) ? 'filled' : 'not_verified';
  }
  if (field.kind === 'radio-group' || field.kind === 'checkbox') {
    const target = field.elements.find((element) => field.kind === 'checkbox' || choiceValue(element) === value);
    if (!target) return 'not_verified';
    // A click is how the page itself sees a choice change: it sets the state and fires click, input
    // and change, which a controlled radio or checkbox needs; an ARIA one is toggled by the page's own
    // click handler. A checked one is left alone.
    if (!isChecked(target)) target.click();
    return (await settled([target])) ? 'filled' : 'not_verified';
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
 * Puts the approved PDF in a file input, as a drop of the file would: through a DataTransfer, then the
 * input and change events the page listens to. A field whose `accept` takes no PDF is left alone.
 */
function attachFile(field: RegisteredField, file: { name: string; data: string }): FieldOutcome {
  const input = field.elements[0] as HTMLInputElement | undefined;
  const view = input?.ownerDocument.defaultView as (Window & typeof globalThis) | null | undefined;
  if (!input || !view || !takesPdf(input.accept)) return 'not_verified';
  const bytes = Uint8Array.from(view.atob(file.data), (char) => char.charCodeAt(0));
  const transfer = new view.DataTransfer();
  transfer.items.add(new view.File([bytes], file.name, { type: 'application/pdf' }));
  input.files = transfer.files;
  input.dispatchEvent(new view.Event('input', { bubbles: true }));
  input.dispatchEvent(new view.Event('change', { bubbles: true }));
  return input.files?.[0]?.name === file.name ? 'filled' : 'not_verified';
}

/**
 * Whether the clicked choices show as chosen: an input at once, an ARIA one after the page renders
 * the click, which a framework may do a moment later.
 */
async function settled(targets: HTMLElement[]): Promise<boolean> {
  if (targets.every(isChecked)) return true;
  if (targets.every((target) => target.localName === 'input')) return false;
  return (await waitFor(() => (targets.every(isChecked) ? true : null), 500)) === true;
}

function takesPdf(accept: string): boolean {
  const kinds = accept
    .split(',')
    .map((kind) => kind.trim().toLowerCase())
    .filter((kind) => kind !== '');
  return kinds.length === 0 || kinds.some((kind) => ['.pdf', 'application/pdf', 'application/*', '*/*'].includes(kind));
}

/**
 * The options a checkbox group write ticks: a JSON list of their positions in the group, such as
 * "[0,2]", since the values of the boxes may repeat. Null for anything else, an empty list, a
 * position the group does not have, or one given twice.
 */
export function chosenPositions(value: string, count: number): number[] | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed) || parsed.length === 0) return null;
  if (!parsed.every((position) => Number.isInteger(position) && position >= 0 && position < count)) return null;
  return new Set(parsed).size === parsed.length ? (parsed as number[]) : null;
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
  return elements
    .map((element) => `${element.localName}:${'type' in element ? element.type : (element.getAttribute('role') ?? '')}`)
    .join('|');
}

function stateOf(elements: HTMLElement[]): string {
  return JSON.stringify(
    elements.map((element) =>
      (element.localName === 'input' && ['radio', 'checkbox'].includes((element as HTMLInputElement).type)) ||
      ['radio', 'checkbox'].includes(element.getAttribute('role') ?? '')
        ? isChecked(element)
        : element.localName === 'select'
          ? [...(element as HTMLSelectElement).selectedOptions].map((option) => option.value)
          : 'value' in element
            ? (element as Control).value
            : (element.textContent ?? ''),
    ),
  );
}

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

/**
 * Chooses an option of a dropdown drawn as a listbox (Google Forms): opens it with a press, then
 * presses and clicks the shown copy of the option with the value, the last one, as the popup follows
 * the list. The choice is read back from the option the listbox marks selected.
 */
async function chooseInDropdown(element: HTMLElement, value: string): Promise<FieldOutcome> {
  const view = element.ownerDocument.defaultView;
  if (!view) return 'not_verified';
  const selected = () =>
    dropdownOptions(element).find((option) => option.getAttribute('aria-selected') === 'true' && dropdownValue(option) === value)
      ? true
      : null;
  const expanded = () => (element.getAttribute('aria-expanded') === 'true' ? true : null);
  // Opens on a press, as most do, else on a click; never both, which would close it again.
  press(element, view);
  if (!(await waitFor(expanded, 400))) element.click();
  const option = await waitFor(() => {
    const shown = [...element.querySelectorAll<HTMLElement>('[role="option"]')].filter(
      (each) => dropdownValue(each) === value && isShown(each),
    );
    return element.getAttribute('aria-expanded') === 'true' ? (shown.at(-1) ?? null) : null;
  });
  if (!option) {
    element.dispatchEvent(new view.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return 'not_verified';
  }
  press(option, view);
  option.click();
  return (await waitFor(selected, 600)) ? 'filled' : 'not_verified';
}
