import type { FieldOutcome, FormFieldKind, FormFillRequest, FormFillResult, FormFillWrite } from '@sabiobra/contracts';
import { type Control, type InspectedForm, isUsable } from './form-inspect';

interface RegisteredField {
  kind: FormFieldKind;
  elements: Control[];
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
    const elements = inspected.elements.get(field.id) as Control[] | undefined;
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
 * to, and reads it back. Any doubt before the first write leaves the whole page untouched.
 */
export function fillForm(registry: FormRegistry | undefined, request: FormFillRequest): FormFillResult {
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

  const outcomes = targets.map(([write, field]) => ({ fieldId: write.fieldId, outcome: writeField(field, write.value) }));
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
    default:
      return true;
  }
}

function writeField(field: RegisteredField, value: string): FieldOutcome {
  if (field.kind === 'radio-group' || field.kind === 'checkbox') {
    const target = field.elements.find((element) => field.kind === 'checkbox' || element.value === value) as
      | HTMLInputElement
      | undefined;
    if (!target) return 'not_verified';
    // A click is how the page itself sees a choice change: it sets the state and fires click, input
    // and change, which a controlled radio or checkbox needs. A checked one is left alone.
    if (!target.checked) target.click();
    return target.checked ? 'filled' : 'not_verified';
  }

  const [element] = field.elements;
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

function shapeOf(elements: Control[]): string {
  return elements.map((element) => `${element.localName}:${'type' in element ? element.type : ''}`).join('|');
}

function stateOf(elements: Control[]): string {
  return JSON.stringify(
    elements.map((element) =>
      element.localName === 'input' && ['radio', 'checkbox'].includes((element as HTMLInputElement).type)
        ? (element as HTMLInputElement).checked
        : element.localName === 'select'
          ? [...(element as HTMLSelectElement).selectedOptions].map((option) => option.value)
          : element.value,
    ),
  );
}
