import { CARD_FIELD_LABEL, type CardField, freeLabel } from '@sabiobra/contracts';
import type { SuggestedField } from '@sabiobra/text-writer';

const MAX_LINKS = 10;
const MAX_OWN_FIELDS = 30;

/** A proposal as the user sees it: its name, its value, what the fields hold now. */
export interface SuggestionRow {
  field: SuggestedField;
  label: string;
  value: string;
  /** The value it would replace; null when it adds a field. */
  now: string | null;
  /** Ticked at first only when it adds a field: the user's own values are never replaced unasked. */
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

/** The field a proposal would change: the one of its type, the link of its name, the own field of its name. */
function target(fields: readonly CardField[], field: SuggestedField): number {
  if (field.kind === 'card') return fields.findIndex((kept) => kept.type === field.key);
  if (field.kind === 'link') return fields.findIndex((kept) => kept.type === 'link' && same(kept.label, field.label));
  return fields.findIndex((kept) => kept.type === undefined && same(kept.label, field.label));
}

const suggestedValue = (field: SuggestedField) => (field.kind === 'link' ? field.url : field.value);

/** The proposals worth showing: what the fields already hold is left out. */
export function suggestionRows(fields: readonly CardField[], suggested: readonly SuggestedField[]): SuggestionRow[] {
  return suggested.flatMap((field): SuggestionRow[] => {
    const value = suggestedValue(field);
    if (field.kind === 'link' && fields.some((kept) => kept.type === 'link' && address(kept.value) === address(value))) return [];
    const kept = fields[target(fields, field)];
    if (kept && same(kept.value, value)) return [];
    const label = kept?.label ?? (field.kind === 'card' ? CARD_FIELD_LABEL[field.key] : field.label);
    return [{ field, label, value, now: kept?.value ?? null, ticked: kept === undefined }];
  });
}

/** The fields with the ticked proposals in, within their limits; saved only when the user saves. */
export function addSuggestions(fields: readonly CardField[], chosen: readonly SuggestedField[]): CardField[] {
  const next = [...fields];
  for (const field of chosen) {
    const value = suggestedValue(field);
    const index = target(next, field);
    if (index >= 0) {
      next[index] = { ...next[index]!, value };
      continue;
    }
    const count = (link: boolean) => next.filter((kept) => (link ? kept.type === 'link' : kept.type === undefined)).length;
    if (field.kind === 'card') {
      next.push({ label: freeLabel(next, CARD_FIELD_LABEL[field.key]), value, type: field.key });
    } else if (field.kind === 'link' && count(true) < MAX_LINKS) {
      next.push({ label: freeLabel(next, field.label), value, type: 'link' });
    } else if (field.kind === 'own' && count(false) < MAX_OWN_FIELDS) {
      next.push({ label: freeLabel(next, field.label), value });
    }
  }
  return next;
}
