import type { FormCard, FormField, FormFieldOption, FormInspection } from '@sabiobra/contracts';

/** What a field asks for: a form card value or one derived from it, such as the first name. */
export type FormKey =
  | 'fullName'
  | 'firstName'
  | 'lastName'
  | 'email'
  | 'phone'
  | 'linkedin'
  | 'github'
  | 'website'
  | 'city'
  | 'country'
  | 'location'
  | 'workAuthorization'
  | 'needsSponsorship'
  | 'willingToRelocate'
  | 'noticePeriod'
  | 'availableFrom'
  | 'salaryExpectation';

/** Always shown for the user's own choice and never selected for them (PROJECT.md §10.6). */
export const SENSITIVE_KEYS: ReadonlySet<FormKey> = new Set([
  'workAuthorization',
  'needsSponsorship',
  'willingToRelocate',
  'noticePeriod',
  'availableFrom',
  'salaryExpectation',
]);

// Questions about who the user is: never ticked for them, answered only as they say (ADR 0010, item 5).
const SENSITIVE_QUESTION = new RegExp(
  [
    'date of birth',
    'birth ?date',
    'dob',
    'age',
    'gender',
    'sex',
    'pronouns?',
    'race',
    'racial',
    'ethnicity',
    'ethnic',
    'hispanic',
    'latin[oax]',
    'veteran',
    'military',
    'disabilit(y|ies)',
    'disabled',
    'sexual orientation',
    'transgender',
    'religion',
    'religious',
    'marital',
    'pregnan(t|cy)',
    'medical',
    'health',
    'criminal',
  ]
    .map((word) => `\\b${word}\\b`)
    .join('|'),
);

/** A question about the user's person: gender, ethnicity, veteran status, health and the like. */
export function isSensitiveQuestion(field: FormField): boolean {
  return SENSITIVE_QUESTION.test(words(`${field.label} ${field.name}`));
}

const YES_NO_KEYS: ReadonlySet<FormKey> = new Set(['needsSponsorship', 'willingToRelocate']);

export interface FieldPlan {
  fieldId: string;
  key: FormKey | null;
  /** The text to type, or for a choice the option value, or `checked` for a checkbox. */
  value: string | null;
  status: 'ready' | 'needs_input' | 'unsupported';
  sensitive: boolean;
  /** Ticked in the review at first: a ready value for an empty field that is not sensitive. */
  selected: boolean;
}

const AUTOCOMPLETE_KEYS: Record<string, FormKey> = {
  name: 'fullName',
  'given-name': 'firstName',
  'family-name': 'lastName',
  email: 'email',
  tel: 'phone',
  'tel-national': 'phone',
  'address-level2': 'city',
  country: 'country',
  'country-name': 'country',
  url: 'website',
};

// Words of a label in order of trust. Each pattern runs on lower-case words (see `words`).
const KEY_PATTERNS: Array<[FormKey, RegExp]> = [
  ['firstName', /\b(first|given) name\b|\bfname\b|\bforename\b/],
  ['lastName', /\b(last|family) name\b|\bsurname\b|\blname\b/],
  ['fullName', /^((your|full|legal|candidate) )*name$|\bfull name\b/],
  ['email', /\be ?mail\b/],
  ['phone', /\b(phone|mobile|cell|telephone|tel)\b/],
  ['linkedin', /\blinked ?in\b/],
  ['github', /\bgit ?hub\b/],
  ['website', /\b(website|portfolio|personal site|homepage|blog)\b/],
  ['city', /\b(city|town)\b/],
  ['country', /\bcountry\b/],
  ['location', /\blocation\b|\bwhere are you (based|located)\b/],
  [
    'workAuthorization',
    /\bauthori[sz](ed|ation)\b|\bright to work\b|\beligible to work\b|\blegally (able|permitted) to work\b|\bwork permit\b/,
  ],
  ['needsSponsorship', /\bsponsor(ship)?\b|\bvisa\b/],
  ['willingToRelocate', /\breloca(te|tion)\b/],
  ['noticePeriod', /\bnotice\b/],
  // "Available" alone also asks about travel or overtime: only with "start" or "from" is it a date.
  ['availableFrom', /\bstart date\b|\bavailability\b|\bavailable (to start|from)\b|\bwhen can you start\b|\bearliest start\b/],
  ['salaryExpectation', /\bsalary\b|\bcompensation\b|\b(desired|expected) pay\b/],
];

// A place in a question is its setting, not what it asks: "authorized to work in the country" asks about authorization.
const PLACE_KEYS = new Set<FormKey>(['city', 'country', 'location']);

// A field about someone or something else: a referrer's email is not the user's.
const OTHER_PARTY =
  /\b(company|employer|school|university|college|referr(er|al)|reference|emergency|manager|recruiter|hiring|citizenship|nationality)\b/;

/**
 * The form key a field asks for, from its `autocomplete` token, else the words of its label, name or
 * placeholder. Words that point to two keys leave it unmapped.
 */
export function keyOfField(field: FormField): FormKey | null {
  const tokens = field.autocomplete.toLowerCase().split(/\s+/);
  const byAutocomplete = AUTOCOMPLETE_KEYS[tokens.at(-1) ?? ''];
  if (byAutocomplete) return byAutocomplete;

  // A placeholder names the field only when nothing else does: under a label it often gives examples
  // ("software, hardware, a website"), not what the field asks for.
  const placeholder = words(field.label) === '' ? field.placeholder : '';
  for (const source of [field.label, field.name, placeholder]) {
    const text = words(source);
    if (text === '') continue;
    if (OTHER_PARTY.test(text)) return null;
    const keys = new Set(KEY_PATTERNS.filter(([, pattern]) => pattern.test(text)).map(([key]) => key));
    if ([...keys].some((key) => !PLACE_KEYS.has(key))) for (const key of PLACE_KEYS) keys.delete(key);
    if (keys.size === 1) return [...keys][0] ?? null;
    if (keys.size > 1) return null;
  }
  return null;
}

/** A proposal for every field of the inspection, in its order. Code only: no model, no page access. */
export function planFill(inspection: FormInspection, card: FormCard): FieldPlan[] {
  return inspection.fields.map((field) => {
    if (field.unsupported !== null) {
      return { fieldId: field.id, key: null, value: null, status: 'unsupported', sensitive: false, selected: false };
    }
    const key = keyOfField(field);
    const sensitive = (key !== null && SENSITIVE_KEYS.has(key)) || isSensitiveQuestion(field);
    // The card's own keys first; an own field fills only a field none of them asks for.
    const own = key === null ? ownField(field, card) : null;
    const value = key !== null ? valueForField(field, key, card) : own === null ? null : ownValue(field, own.value);
    const status = value === null ? 'needs_input' : 'ready';
    return {
      fieldId: field.id,
      key,
      value,
      status,
      sensitive,
      // An own field named only inside a longer question is shown for a check, not ticked.
      selected: status === 'ready' && !sensitive && field.filled === false && (own === null || own.exact),
    };
  });
}

/**
 * The user's own field a form field asks for: one whose label is the field's label, name or
 * placeholder (exact), or a phrase of whole words in it; the longest wins, and a tie leaves it.
 */
function ownField(field: FormField, card: FormCard): { value: string; exact: boolean } | null {
  const placeholder = labelWords(field.label) === '' ? field.placeholder : '';
  for (const source of [field.label, field.name, placeholder]) {
    const text = labelWords(source);
    if (text === '') continue;
    const exact = card.custom.find((own) => labelWords(own.label) === text);
    if (exact) return { value: exact.value, exact: true };
    const inside = card.custom
      .filter((own) => labelWords(own.label) !== '' && ` ${text} `.includes(` ${labelWords(own.label)} `))
      .sort((a, b) => labelWords(b.label).length - labelWords(a.label).length);
    const [first, second] = inside;
    if (first && (second === undefined || labelWords(second.label).length < labelWords(first.label).length)) {
      return { value: first.value, exact: false };
    }
    if (first) return null;
  }
  return null;
}

/** An own field's value in the shape of the form field: the option that says it, or the text. */
function ownValue(field: FormField, value: string): string | null {
  switch (field.kind) {
    case 'select':
    case 'radio-group':
      return oneOption(field.options, value);
    case 'combobox':
      return field.options.length > 0 ? oneOption(field.options, value) : fitting(field, value);
    case 'checkbox':
      return leadingAnswer(value) === 'yes' ? 'checked' : null;
    case 'checkbox-group':
      return null;
    case 'date':
      return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
    case 'number':
      return onlyNumber(value);
    default:
      return fitting(field, value);
  }
}

function oneOption(options: FormFieldOption[], value: string): string | null {
  const found = options.filter((option) => same(option.label, value) || same(option.value, value));
  return found.length === 1 ? found[0]!.value : null;
}

function valueForField(field: FormField, key: FormKey, card: FormCard): string | null {
  const value = cardValue(key, card);
  if (value === null || value === '') return null;

  switch (field.kind) {
    case 'select':
    case 'radio-group':
      return optionFor(field.options, key, value);
    case 'checkbox':
      return YES_NO_KEYS.has(key) && value === 'yes' ? 'checked' : null;
    case 'checkbox-group':
      return null;
    case 'email':
      return key === 'email' ? fitting(field, value) : null;
    case 'tel':
      return key === 'phone' ? fitting(field, value) : null;
    case 'url':
      return key === 'linkedin' || key === 'github' || key === 'website' ? fitting(field, value) : null;
    case 'date':
      return key === 'availableFrom' ? value : null;
    case 'number':
      return onlyNumber(value);
    case 'combobox':
      // Once its options were read, a custom select is a choice like any other; else its option is named by text.
      if (field.options.length > 0) return optionFor(field.options, key, value);
      // Its options unread, a select that asks Yes or No is most likely to list them as such.
      if (YES_NO_KEYS.has(key)) return value === 'yes' ? 'Yes' : 'No';
      return fitting(field, { yes: 'Yes', no: 'No', none: value }[leadingAnswer(value) ?? 'none']);
    case 'text':
    case 'textarea':
      return fitting(field, YES_NO_KEYS.has(key) ? (value === 'yes' ? 'Yes' : 'No') : value);
  }
}

function cardValue(key: FormKey, card: FormCard): string | null {
  const [first = '', ...rest] = card.fullName.split(/\s+/).filter(Boolean);
  switch (key) {
    case 'firstName':
      return first;
    case 'lastName':
      return rest.join(' ');
    case 'linkedin':
      return linkMatching(card, /\blinked ?in\b/, 'linkedin.com');
    case 'github':
      return linkMatching(card, /\bgit ?hub\b/, 'github.com');
    case 'website':
      return linkMatching(card, /\b(website|portfolio|site|personal|homepage|blog)\b/, null);
    case 'location':
      return [card.city, card.country].filter((part) => part !== '').join(', ');
    default:
      return card[key];
  }
}

function linkMatching(card: FormCard, label: RegExp, host: string | null): string | null {
  const link = card.links.find((each) => {
    if (label.test(words(each.label))) return true;
    if (host === null) return false;
    const { hostname } = new URL(each.url);
    return hostname === host || hostname.endsWith(`.${host}`);
  });
  return link?.url ?? null;
}

/** The one option that says the card's value; none or several leave the choice to the user. */
function optionFor(options: FormFieldOption[], key: FormKey, value: string): string | null {
  const answer = YES_NO_KEYS.has(key) ? value : leadingAnswer(value);
  const exact = options.filter((option) => same(option.label, value) || same(option.value, value));
  const matches =
    YES_NO_KEYS.has(key) || (exact.length === 0 && answer !== null)
      ? options.filter((option) => answers(option) === answer)
      : exact;
  return matches.length === 1 ? (matches[0]?.value ?? null) : null;
}

/** The Yes or No a card text starts with, such as "Yes in Uruguay"; null when it starts otherwise. */
function leadingAnswer(value: string): 'yes' | 'no' | null {
  const first = words(value).split(' ')[0];
  return first === 'yes' || first === 'no' ? first : null;
}

function answers(option: FormFieldOption): 'yes' | 'no' | null {
  const label = words(option.label).split(' ')[0];
  if (label === 'yes' || label === 'no') return label;
  const value = option.value.trim().toLowerCase();
  if (value === 'yes' || value === 'true') return 'yes';
  if (value === 'no' || value === 'false') return 'no';
  return null;
}

/**
 * The one number in a value, for a number field: "USD 5,000 per month" gives 5000. A range, a
 * shorthand such as "60k" or a decimal comma leaves the field to the user.
 */
function onlyNumber(value: string): string | null {
  const found = [...value.matchAll(/\d[\d,]*(?:\.\d+)?([a-zA-Z])?/g)];
  const [match] = found;
  if (found.length !== 1 || !match || match[1] !== undefined) return null;
  const number = match[0];
  return /^(\d{1,3}(,\d{3})+|\d+)(\.\d+)?$/.test(number) ? number.replaceAll(',', '') : null;
}

function fitting(field: FormField, value: string): string | null {
  return field.maxLength !== null && value.length > field.maxLength ? null : value;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Lower-case words, with camelCase and separators split: "githubUrl" → "github url". */
function words(text: string): string {
  return text
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .toLowerCase()
    .trim();
}

/** Words of an own field's label or a form's, in any script: the user names fields in their language. */
function labelWords(text: string): string {
  return text
    .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .toLowerCase()
    .trim();
}
