import {
  type FormField,
  type FormFieldKind,
  type FormFieldOption,
  type FormInspection,
  MAX_FIELD_OPTIONS,
  MAX_FORM_FIELDS,
  type UnsupportedReason,
} from '@sabiobra/contracts';

export interface InspectedForm {
  inspection: FormInspection;
  /** The elements behind each field ID, kept in the page for the fill; a group has several. */
  elements: Map<string, HTMLElement[]>;
}

export type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

const SKIPPED_TYPES = new Set(['hidden', 'submit', 'button', 'reset', 'image']);
const TEXT_KINDS = new Set<string>(['text', 'search', 'email', 'tel', 'url', 'number', 'date']);

// What the engine never reads or writes, for security (ADR 0010): passwords, codes, payment data and ID numbers.
// Matched on words, so "latin" is not "tin".
const SENSITIVE_AUTOCOMPLETE = /^(current-password|new-password|one-time-code|cc-.*)$/;
const SENSITIVE_WORDS = new RegExp(
  [
    'pass(word|code)',
    'otp',
    'one time (code|password)',
    'verification code',
    'security code',
    'cvv',
    'cvc',
    '(credit|debit|card) (card )?number',
    'credit card',
    'iban',
    'routing number',
    '(bank )?account number',
    'ssn',
    'social (security|insurance)',
    'national (id|identity|insurance)',
    'passport',
    'tax (id|number)',
    'tin',
    'driver s? licen[cs]e',
  ]
    .map((word) => `\\b${word}\\b`)
    .join('|'),
);
// A checkbox or radio with these words gives consent or makes a legal statement.
const CONSENT_WORDS =
  /\b(consent|i agree|agree to|terms( and conditions| of (use|service))?|privacy (policy|notice)|acknowledge|certify|attest|gdpr|i confirm|i understand)\b/;

/**
 * Describes the visible, enabled fields of the top document (PROJECT.md §10.6): never their values,
 * only whether one is there, and not even that for an unsupported field. Runs in the page.
 */
export function inspectForm(document: Document): InspectedForm {
  const view = document.defaultView;
  if (!view) throw new Error('inspectForm needs a document attached to a window');

  const fields: FormField[] = [];
  const elements = new Map<string, HTMLElement[]>();
  const groups = new Map<string, FormField>();
  const formKeys = new Map<HTMLFormElement | null, number>();
  let truncated = false;

  const add = (field: Omit<FormField, 'id'>, members: HTMLElement[]): FormField | null => {
    if (fields.length === MAX_FORM_FIELDS) {
      truncated = true;
      return null;
    }
    const id = `f${fields.length + 1}`;
    const added = { id, ...field };
    fields.push(added);
    elements.set(id, members);
    return added;
  };

  const found = queryAllDeep<HTMLElement>(
    document,
    'input, select, textarea, [role="combobox"], [aria-haspopup="listbox"], [role="listbox"][aria-expanded], [role="radio"], [role="checkbox"], button[aria-haspopup]',
  );
  const ariaGroups = new Map<Element, FormField>();
  // A hidden input that only stores a custom widget's value, as Material UI keeps one, is not a field.
  const controls = found.filter(
    (element): element is Control => isControl(element) && element.getAttribute('aria-hidden') !== 'true',
  );
  for (const element of found) {
    if (isAriaChoice(element)) {
      if (!isUsable(element, view) || element.closest('[aria-disabled="true"]') || insideAriaHidden(element)) continue;
      const container = choiceContainer(element);
      const existing = container ? ariaGroups.get(container) : undefined;
      if (existing) {
        addAriaToGroup(existing, element, elements);
      } else if (element.getAttribute('role') === 'checkbox' && (container === null || ariaChoicesIn(container) < 2)) {
        add(describeAriaCheckbox(element, document), [element]);
      } else {
        const group = add(startAriaGroup(element, container, document), [element]);
        if (group && container) ariaGroups.set(container, group);
      }
      continue;
    }
    if (isDropdown(element)) {
      if (isUsable(element, view) && !insideAriaHidden(element)) add(describeDropdown(element, document), [element]);
      continue;
    }
    if (!isControl(element)) {
      // A button that opens a menu is a field only when a label names it, as a multi-select is drawn.
      if (isMenuButton(element) && labelsText(element) === '') continue;
      // A custom select drawn without a native control; a wrapper around an input is described by that input.
      if (element.querySelector(FIELD_SELECTOR) === null && isUsable(element, view) && !insideAriaHidden(element)) {
        add(describeCombobox(element, document), [element]);
      }
      continue;
    }
    const control = element;
    if (control.getAttribute('aria-hidden') === 'true') continue;
    if (isInput(control) && SKIPPED_TYPES.has(control.type)) continue;
    if (!isUsable(control, view)) continue;
    // Described so the user sees it was found, never filled (ADR 0010).
    if (looksLikeTrap(control, view)) {
      add({ ...describeControl(control, document), options: [], filled: null, unsupported: 'hidden' }, [control]);
      continue;
    }
    if (insideAriaHidden(control)) continue;

    if (isInput(control) && (control.type === 'radio' || control.type === 'checkbox')) {
      const sameName =
        control.name === ''
          ? []
          : controls.filter(
              (other) =>
                isInput(other) &&
                other.type === control.type &&
                other.name === control.name &&
                other.form === control.form &&
                isUsable(other, view),
            );
      const grouped = control.type === 'radio' || sameName.length > 1;
      if (!grouped) {
        add(describeCheckbox(control, document), [control]);
        continue;
      }
      if (!formKeys.has(control.form)) formKeys.set(control.form, formKeys.size);
      const key = `${formKeys.get(control.form)}\u0000${control.type}\u0000${control.name}`;
      const existing = control.name === '' ? undefined : groups.get(key);
      if (existing) {
        addToGroup(existing, control, elements, document);
      } else {
        const group = add(startGroup(control, document), [control]);
        if (group && control.name !== '') groups.set(key, group);
      }
      continue;
    }

    add(describeControl(control, document), [control]);
  }

  // A group is judged once all its options are known: a consent option makes it sensitive too.
  for (const field of fields) {
    const isGroup = field.kind === 'radio-group' || field.kind === 'checkbox-group';
    if (
      isGroup &&
      field.unsupported === null &&
      CONSENT_WORDS.test(words(field.options.map((option) => option.label).join(' ')))
    ) {
      Object.assign(field, { unsupported: 'consent', filled: null, options: [] });
    }
  }

  return { inspection: { origin: document.location.origin, fields, truncated }, elements };
}

function describeControl(control: Control, document: Document): Omit<FormField, 'id'> {
  const base = baseOf(control, labelOf(control, document));
  let kind: FormFieldKind;
  let unsupported: UnsupportedReason | null = null;

  if (isSelect(control)) {
    kind = 'select';
  } else if (control.localName === 'textarea') {
    kind = 'textarea';
  } else if (control.type === 'password') {
    kind = 'text';
    unsupported = 'sensitive';
  } else if (control.type === 'file') {
    kind = 'text';
    unsupported = 'file';
  } else if (TEXT_KINDS.has(control.type)) {
    kind = isCombobox(control) ? 'combobox' : control.type === 'search' ? 'text' : (control.type as FormFieldKind);
  } else {
    kind = 'text';
    unsupported = 'widget';
  }

  if (unsupported === null && isSensitive(base)) unsupported = 'sensitive';
  if (unsupported === null && isWidget(control)) unsupported = 'widget';

  if (unsupported !== null) return { ...base, kind, options: [], filled: null, unsupported };
  const options = isSelect(control) ? selectOptions(control) : [];
  const filled = isSelect(control) ? [...control.selectedOptions].some((option) => option.value !== '') : control.value !== '';
  return { ...base, kind, options, filled, unsupported };
}

function describeCheckbox(control: HTMLInputElement, document: Document): Omit<FormField, 'id'> {
  const base = baseOf(control, labelOf(control, document));
  const unsupported = isSensitive(base) ? 'sensitive' : CONSENT_WORDS.test(words(base.label)) ? 'consent' : null;
  return {
    ...base,
    kind: 'checkbox',
    options: [],
    filled: unsupported === null ? control.checked : null,
    unsupported,
  };
}

function startGroup(control: HTMLInputElement, document: Document): Omit<FormField, 'id'> {
  const base = { ...baseOf(control, groupLabelOf(control, document)), maxLength: null };
  const sensitive = isSensitive(base);
  return {
    ...base,
    kind: control.type === 'radio' ? 'radio-group' : 'checkbox-group',
    options: sensitive ? [] : [optionOf(control, document)],
    filled: sensitive ? null : control.checked,
    unsupported: sensitive ? 'sensitive' : null,
  };
}

function addToGroup(group: FormField, control: HTMLInputElement, elements: Map<string, HTMLElement[]>, document: Document): void {
  elements.get(group.id)?.push(control);
  group.required ||= isRequired(control);
  if (group.unsupported !== null) return;
  if (group.options.length < MAX_FIELD_OPTIONS) group.options.push(optionOf(control, document));
  group.filled ||= control.checked;
}

/**
 * A radio or checkbox drawn without an input, as Google Forms draws them: an element with
 * role="radio" or "checkbox" and aria-checked, which the page toggles on a click (ADR 0010).
 */
function isAriaChoice(element: HTMLElement): boolean {
  const role = element.getAttribute('role');
  return (role === 'radio' || role === 'checkbox') && !isControl(element) && element.querySelector(FIELD_SELECTOR) === null;
}

/**
 * The element that holds the choices of one question: a radiogroup, or for checkboxes a group or a
 * list; without one, the parent the choices sit in side by side, as chips are drawn.
 */
function choiceContainer(element: HTMLElement): Element | null {
  const role = element.getAttribute('role') ?? '';
  const named =
    role === 'radio'
      ? element.closest('[role="radiogroup"]')
      : element.closest('[role="group"], [role="list"], [role="radiogroup"]');
  if (named) return named;
  const parent = element.parentElement;
  return parent && ariaChoicesIn(parent, role, true) > 1 ? parent : null;
}

function ariaChoicesIn(container: Element, role = 'checkbox', ownOnly = false): number {
  const choices = ownOnly ? [...container.children] : [...container.querySelectorAll(`[role="${role}"]`)];
  return choices.filter((choice) => choice.getAttribute('role') === role && isAriaChoice(choice as HTMLElement)).length;
}

/** Whether a radio or checkbox, an input or an ARIA one, is chosen. */
export function isChecked(element: HTMLElement): boolean {
  return element.localName === 'input' ? (element as HTMLInputElement).checked : element.getAttribute('aria-checked') === 'true';
}

/** The value of a choice: an input's value, else the data-value or the name of an ARIA one. */
export function choiceValue(element: HTMLElement): string {
  if (element.localName === 'input') return (element as HTMLInputElement).value;
  return clip(element.getAttribute('data-value') ?? ariaChoiceLabel(element, element.ownerDocument), 200);
}

function ariaChoiceLabel(element: HTMLElement, document: Document): string {
  const aria = cleanLabel(element.getAttribute('aria-label') ?? '');
  if (aria !== '') return aria;
  const byIds = labelledBy(element, document);
  if (byIds !== '') return byIds;
  // Its own text first: a label around it may hold the question and the other choices too.
  const own = cleanLabel(element.textContent ?? '');
  if (own !== '') return own;
  const label = element.closest('label');
  return label ? cleanLabel(textOf(label)) : textAfter(element);
}

/** The text right after a checkbox drawn as a button, where its label is usually written. */
function textAfter(element: Element): string {
  for (let sibling = element.nextElementSibling; sibling; sibling = sibling.nextElementSibling) {
    // A hidden input that keeps the value is passed over; a field or another choice ends the search.
    const field = sibling.matches(FIELD_SELECTOR) && sibling.getAttribute('aria-hidden') !== 'true';
    if (
      field ||
      sibling.matches('[role="checkbox"], [role="radio"]') ||
      sibling.querySelector('[role="checkbox"], [role="radio"]')
    ) {
      return '';
    }
    const text = cleanLabel(textOf(sibling));
    if (text !== '') return text;
  }
  return '';
}

function ariaBase(label: string, required: boolean) {
  return { label: clip(label, 300), name: '', autocomplete: '', placeholder: '', required, maxLength: null };
}

function ariaOption(element: HTMLElement, document: Document): FormFieldOption {
  const label = ariaChoiceLabel(element, document);
  return { value: choiceValue(element), label: clip(label || choiceValue(element), 200) };
}

function describeAriaCheckbox(element: HTMLElement, document: Document): Omit<FormField, 'id'> {
  const base = ariaBase(ariaChoiceLabel(element, document), element.getAttribute('aria-required') === 'true');
  const unsupported = isSensitive(base) ? 'sensitive' : CONSENT_WORDS.test(words(base.label)) ? 'consent' : null;
  return { ...base, kind: 'checkbox', options: [], filled: unsupported === null ? isChecked(element) : null, unsupported };
}

function startAriaGroup(element: HTMLElement, container: Element | null, document: Document): Omit<FormField, 'id'> {
  // A label around the choices holds the question; its text leaves the choices out when they are buttons.
  const around = container?.closest('label');
  const label = container
    ? labelledBy(container, document) ||
      cleanLabel(container.getAttribute('aria-label') ?? '') ||
      (around ? cleanLabel(textOf(around)) : '') ||
      textBefore(container)
    : textBefore(element);
  const required = container?.getAttribute('aria-required') === 'true' || element.getAttribute('aria-required') === 'true';
  const base = ariaBase(label, required);
  const sensitive = isSensitive(base);
  return {
    ...base,
    kind: element.getAttribute('role') === 'radio' ? 'radio-group' : 'checkbox-group',
    options: sensitive ? [] : [ariaOption(element, document)],
    filled: sensitive ? null : isChecked(element),
    unsupported: sensitive ? 'sensitive' : null,
  };
}

function addAriaToGroup(group: FormField, element: HTMLElement, elements: Map<string, HTMLElement[]>): void {
  elements.get(group.id)?.push(element);
  if (group.unsupported !== null) return;
  if (group.options.length < MAX_FIELD_OPTIONS) group.options.push(ariaOption(element, element.ownerDocument));
  group.filled ||= isChecked(element);
}

/**
 * A dropdown drawn as Google Forms draws it: a listbox with aria-expanded that holds its own options,
 * the first an empty placeholder; a list a custom select opens is not one (ADR 0010).
 */
export function isDropdown(element: Element): boolean {
  return (
    element.getAttribute('role') === 'listbox' &&
    element.hasAttribute('aria-expanded') &&
    element.parentElement?.closest('[role="combobox"], [role="listbox"]') == null &&
    element.querySelector('[role="option"]') !== null
  );
}

/** The options of a dropdown with a value, once each: its popup may hold copies of them. */
export function dropdownOptions(element: Element): HTMLElement[] {
  const seen = new Set<string>();
  return [...element.querySelectorAll<HTMLElement>('[role="option"]')].filter((option) => {
    const value = option.getAttribute('data-value') ?? cleanLabel(textOf(option));
    if (value === '' || seen.has(value)) return false;
    seen.add(value);
    return true;
  });
}

export function dropdownValue(option: Element): string {
  return clip(option.getAttribute('data-value') ?? cleanLabel(textOf(option)), 200);
}

function describeDropdown(element: HTMLElement, document: Document): Omit<FormField, 'id'> {
  const label =
    labelledBy(element, document, element.id) || cleanLabel(element.getAttribute('aria-label') ?? '') || textBefore(element);
  const base = ariaBase(label, element.getAttribute('aria-required') === 'true');
  if (isSensitive(base)) return { ...base, kind: 'combobox', options: [], filled: null, unsupported: 'sensitive' };
  const options = dropdownOptions(element);
  return {
    ...base,
    kind: 'combobox',
    options: options.slice(0, MAX_FIELD_OPTIONS).map((option) => ({
      value: dropdownValue(option),
      label: clip(cleanLabel(textOf(option)) || dropdownValue(option), 200),
    })),
    filled: options.some((option) => option.getAttribute('aria-selected') === 'true'),
    unsupported: null,
  };
}

function baseOf(control: Control, label: string) {
  return {
    label: clip(label, 300),
    name: clip(control.name, 200),
    autocomplete: clip(control.getAttribute('autocomplete')?.trim() ?? '', 100),
    placeholder: clip(control.getAttribute('placeholder')?.trim() ?? '', 200),
    required: isRequired(control) || starred(control),
    maxLength: 'maxLength' in control && control.maxLength > 0 ? control.maxLength : null,
  };
}

function isRequired(control: Control): boolean {
  return control.required || control.getAttribute('aria-required') === 'true';
}

function isSensitive(base: { label: string; name: string; autocomplete: string; placeholder: string }): boolean {
  if (SENSITIVE_AUTOCOMPLETE.test(base.autocomplete.toLowerCase())) return true;
  return SENSITIVE_WORDS.test(words([base.label, base.name, base.placeholder].join(' ')));
}

/** An input that opens a list of options to choose from: an autocomplete or a custom select. */
function isCombobox(control: Control): boolean {
  const autocomplete = control.getAttribute('aria-autocomplete');
  return (
    control.getAttribute('role') === 'combobox' ||
    autocomplete === 'list' ||
    autocomplete === 'both' ||
    control.getAttribute('aria-haspopup') === 'listbox'
  );
}

/** A control that opens something else, such as a date picker dialog, which the engine does not drive. */
function isWidget(control: Control): boolean {
  const popup = control.getAttribute('aria-haspopup');
  return !isCombobox(control) && popup !== null && popup !== 'false';
}

/**
 * A custom select without a native control (Material UI, for one): named by its label or the text
 * before it, never by its own text, which is the value chosen.
 */
function describeCombobox(element: HTMLElement, document: Document): Omit<FormField, 'id'> {
  const aria = cleanLabel(element.getAttribute('aria-label') ?? '');
  const label = labelledBy(element, document, element.id) || aria || labelsText(element) || textBefore(element);
  const base = {
    label: clip(label, 300),
    name: clip(element.getAttribute('name') ?? '', 200),
    autocomplete: '',
    placeholder: '',
    required: element.getAttribute('aria-required') === 'true' || starred(element),
    maxLength: null,
  };
  const sensitive = isSensitive(base);
  // Its menu holds menu items, not options the engine can choose: shown, left to the user.
  if (!sensitive && isMenuButton(element)) return { ...base, kind: 'combobox', options: [], filled: null, unsupported: 'widget' };
  return {
    ...base,
    kind: 'combobox',
    options: [],
    filled: sensitive ? null : comboboxFilled(element),
    unsupported: sensitive ? 'sensitive' : null,
  };
}

/** A button that opens a menu rather than a list of options. */
function isMenuButton(element: Element): boolean {
  const popup = element.getAttribute('aria-haspopup');
  return element.localName === 'button' && element.getAttribute('role') !== 'combobox' && popup !== 'listbox' && popup !== null;
}

/** The text of the labels a labelable element has, as a button named by `<label for>`. */
function labelsText(element: Element): string {
  const labels = (element as Partial<HTMLButtonElement>).labels;
  return cleanLabel([...(labels ?? [])].map(textOf).join(' '));
}

/** Whether a field's label ends in a star, the common mark of a required field. */
function starred(element: Element): boolean {
  const labels = [...((element as Partial<HTMLInputElement>).labels ?? [])].map(textOf).join(' ');
  const raw = labels.trim() !== '' ? labels : textBeforeRaw(element);
  return /\*[\s:]*$/.test(raw.trim());
}

/** Whether a custom select shows a choice: by the hidden input that keeps its value, else by its own text. */
function comboboxFilled(element: HTMLElement): boolean {
  const stored = element.parentElement?.querySelector<HTMLInputElement>('input[aria-hidden="true"]');
  if (stored) return stored.value !== '';
  return (element.textContent ?? '').replace(/[\s\u200b]+/g, '') !== '';
}

/** Inside aria-hidden: hidden from people, as the page behind an open dialog is. */
function insideAriaHidden(element: Element): boolean {
  for (let node = parentAcross(element); node; node = parentAcross(node)) {
    if (node.getAttribute('aria-hidden') === 'true') return true;
  }
  return false;
}

/** The parent element, or the host of the shadow root an element sits at the top of. */
function parentAcross(element: Element): Element | null {
  if (element.parentElement) return element.parentElement;
  const parent = element.parentNode;
  return parent !== null && 'host' in parent ? (parent as ShadowRoot).host : null;
}

/**
 * The elements that match, in the document and in every open shadow root in it, in the order they
 * are drawn: application forms such as Manatal's draw their fields in a shadow root (2026-12-19).
 * Closed shadow roots cannot be read.
 */
export function queryAllDeep<T extends Element = Element>(root: Document | ShadowRoot, selector: string): T[] {
  const found: T[] = [];
  const walk = (scope: Document | ShadowRoot) => {
    const document = scope.ownerDocument ?? (scope as Document);
    const walker = document.createTreeWalker(scope, 1 /* NodeFilter.SHOW_ELEMENT */);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const element = node as Element;
      if (element.matches(selector)) found.push(element as T);
      if (element.shadowRoot) walk(element.shadowRoot);
    }
  };
  walk(root);
  return found;
}

/**
 * A field typed into that is displayed but drawn where people cannot see it, as a honeypot is: moved
 * off the screen, at most 1 px in size or transparent. A form that finds such a field filled takes the
 * submission for a bot's (ADR 0010). Radios and checkboxes are drawn over transparent inputs, so they
 * never count.
 */
function looksLikeTrap(element: Element, view: Window): boolean {
  const typed =
    element.localName === 'textarea' ||
    (element.localName === 'input' && !['radio', 'checkbox', 'file'].includes((element as HTMLInputElement).type));
  if (!typed) return false;
  const own = view.getComputedStyle(element);
  if (pixels(own.width) <= 1 && pixels(own.height) <= 1) return true;
  for (let node: Element | null = element; node && node.localName !== 'body'; node = node.parentElement) {
    const style = view.getComputedStyle(node);
    if (style.opacity === '0') return true;
    if (
      (style.position === 'absolute' || style.position === 'fixed') &&
      (pixels(style.left) <= -1000 || pixels(style.top) <= -1000)
    ) {
      return true;
    }
  }
  return false;
}

/** A CSS length in px, or NaN for "auto" and the like, which no comparison takes. */
function pixels(value: string): number {
  return value.endsWith('px') ? Number.parseFloat(value) : Number.NaN;
}

/** Visible, enabled and writable: only such fields are described. */
export function isUsable(control: Element, view: Window): boolean {
  if ((control as Partial<HTMLInputElement>).disabled === true || control.matches(':disabled')) return false;
  if (control.closest('fieldset[disabled]') || control.getAttribute('aria-disabled') === 'true') return false;
  if ((control as Partial<HTMLInputElement>).readOnly === true) return false;
  for (let element: Element | null = control; element; element = parentAcross(element)) {
    if (element.hasAttribute('hidden')) return false;
    const style = view.getComputedStyle(element);
    if (style.display === 'none') return false;
    if (element === control && (style.visibility === 'hidden' || style.visibility === 'collapse')) return false;
  }
  return true;
}

function labelOf(control: Control, document: Document): string {
  const byIds = labelledBy(control, document);
  if (byIds !== '') return byIds;
  const aria = control.getAttribute('aria-label')?.trim();
  if (aria) return cleanLabel(aria);
  const labels = [...(control.labels ?? [])].map(textOf).filter((text) => text !== '');
  if (labels.length > 0) return cleanLabel(labels.join(' '));
  const title = cleanLabel(control.getAttribute('title') ?? '');
  return title !== '' ? title : textBefore(control);
}

/**
 * The text shown before a field that has no label of its own, as Material UI and many form builders
 * draw it: the nearest earlier sibling with text, of the field or of one of its containers. An earlier
 * sibling holding another field ends the search, so a field never takes the name of the one before.
 */
function textBefore(start: Element): string {
  return cleanLabel(textBeforeRaw(start));
}

/** The text before a field as it is written, a required star kept. */
function textBeforeRaw(start: Element): string {
  let node: Element = start;
  for (let depth = 0; depth < 6 && node.parentElement; depth += 1) {
    for (let sibling = node.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
      if (sibling.matches(FIELD_SELECTOR) || sibling.querySelector(FIELD_SELECTOR)) return '';
      const text = textOf(sibling);
      if (cleanLabel(text) !== '') return text;
    }
    node = node.parentElement;
    if (node.localName === 'form' || node.localName === 'body') return '';
  }
  return '';
}

const FIELD_SELECTOR = 'input:not([type="hidden"]), select, textarea';

/** A group is named by its container: `role="radiogroup"` or `"group"`, else the fieldset legend. */
function groupLabelOf(control: HTMLInputElement, document: Document): string {
  const container = control.closest('[role="radiogroup"], [role="group"]');
  if (container) {
    const byIds = labelledBy(container, document);
    if (byIds !== '') return byIds;
    const aria = container.getAttribute('aria-label')?.trim();
    if (aria) return cleanLabel(aria);
  }
  const legend = control.closest('fieldset')?.querySelector(':scope > legend');
  const byLegend = legend ? cleanLabel(textOf(legend)) : '';
  return byLegend !== '' ? byLegend : textBefore(container ?? control);
}

/** The text of the elements `aria-labelledby` names, leaving out `self`: a custom select names itself for its value. */
function labelledBy(element: Element, document: Document, self = ''): string {
  const ids =
    element
      .getAttribute('aria-labelledby')
      ?.split(/\s+/)
      .filter((id) => id !== '' && id !== self) ?? [];
  const parts = ids.flatMap((id) => {
    const root = element.getRootNode() as Document | ShadowRoot;
    const target = ('getElementById' in root ? root.getElementById(id) : null) ?? document.getElementById(id);
    return target ? [textOf(target)] : [];
  });
  return cleanLabel(parts.join(' '));
}

function optionOf(control: HTMLInputElement, document: Document): FormFieldOption {
  return { value: clip(control.value, 200), label: clip(labelOf(control, document) || control.value, 200) };
}

function selectOptions(select: HTMLSelectElement): FormFieldOption[] {
  return [...select.options]
    .filter((option) => option.value !== '')
    .slice(0, MAX_FIELD_OPTIONS)
    .map((option) => ({ value: clip(option.value, 200), label: clip(cleanLabel(option.text), 200) }));
}

/** Text of a label, without the text of the controls inside it. */
function textOf(element: Element): string {
  let text = '';
  for (const child of element.childNodes) {
    if (child.nodeType === child.TEXT_NODE) text += child.nodeValue ?? '';
    else if (child.nodeType === child.ELEMENT_NODE) {
      const tag = (child as Element).localName;
      if (!['input', 'select', 'textarea', 'script', 'style', 'button'].includes(tag)) text += textOf(child as Element);
    }
  }
  return text;
}

/** Whitespace collapsed, a required mark and a trailing colon removed. */
function cleanLabel(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\s*:]+$/, '')
    .replace(/^\*\s*/, '');
}

/** Lower-case words, with camelCase and separators split: "passportNumber" → "passport number". */
function words(text: string): string {
  return text
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .toLowerCase()
    .trim();
}

function clip(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max);
}

// Tag checks instead of `instanceof`: a field may come from another realm, such as a same-origin frame.
function isInput(control: Control): control is HTMLInputElement {
  return control.localName === 'input';
}

function isControl(element: Element): element is Control {
  return element.localName === 'input' || element.localName === 'select' || element.localName === 'textarea';
}

function isSelect(control: Control): control is HTMLSelectElement {
  return control.localName === 'select';
}
