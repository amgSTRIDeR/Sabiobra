import type { FormCard } from '@sabiobra/contracts';
import type { SuggestCardKey, SuggestedField } from '@sabiobra/text-writer';

const MAX_LINKS = 10;
const MAX_OWN_FIELDS = 30;

/** The names Autofill data shows for its keys. */
const KEY_LABEL: Record<SuggestCardKey, string> = {
  fullName: 'Full name',
  email: 'Email',
  phone: 'Phone',
  city: 'City',
  country: 'Country',
  workAuthorization: 'Work authorization',
  needsSponsorship: 'Needs visa sponsorship',
  willingToRelocate: 'Willing to relocate',
  noticePeriod: 'Notice period',
  availableFrom: 'Available from',
  salaryExpectation: 'Salary expectation',
};

/** A proposal as the user sees it: its name, its value, what the form data holds now. */
export interface SuggestionRow {
  field: SuggestedField;
  label: string;
  value: string;
  /** The value it would replace; null when the place is empty. */
  now: string | null;
  /** Ticked at first only when it fills an empty place: the user's own values are never replaced unasked. */
  ticked: boolean;
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const address = (url: string) =>
  url
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/+$/, '');

/** The proposals worth showing: what the form data already holds is left out. */
export function suggestionRows(card: FormCard, fields: readonly SuggestedField[]): SuggestionRow[] {
  return fields.flatMap((field): SuggestionRow[] => {
    if (field.kind === 'card') {
      const current = card[field.key] ?? '';
      if (same(current, field.value)) return [];
      const now = current === '' ? null : current;
      return [{ field, label: KEY_LABEL[field.key], value: field.value, now, ticked: now === null }];
    }
    if (field.kind === 'link') {
      if (card.links.some((link) => address(link.url) === address(field.url))) return [];
      const named = card.links.find((link) => same(link.label, field.label));
      const now = named?.url ?? null;
      return [{ field, label: field.label, value: field.url, now, ticked: now === null }];
    }
    const named = card.custom.find((own) => same(own.label, field.label));
    if (named && same(named.value, field.value)) return [];
    const now = named?.value ?? null;
    return [{ field, label: field.label, value: field.value, now, ticked: now === null }];
  });
}

/** The form data with the ticked proposals in, within its limits; saved only when the user saves. */
export function addSuggestions(card: FormCard, fields: readonly SuggestedField[]): FormCard {
  let next = { ...card, links: [...card.links], custom: [...card.custom] };
  for (const field of fields) {
    if (field.kind === 'card') {
      const key = field.key;
      next = { ...next, [key]: field.value, hidden: next.hidden.filter((removed) => removed !== key) };
    } else if (field.kind === 'link') {
      const index = next.links.findIndex((link) => same(link.label, field.label));
      if (index >= 0) next.links[index] = { ...next.links[index]!, url: field.url };
      else if (next.links.length < MAX_LINKS) next.links.push({ label: field.label, url: field.url });
    } else {
      const index = next.custom.findIndex((own) => same(own.label, field.label));
      if (index >= 0) next.custom[index] = { ...next.custom[index]!, value: field.value };
      else if (next.custom.length < MAX_OWN_FIELDS) next.custom.push({ label: field.label, value: field.value });
    }
  }
  return next;
}
