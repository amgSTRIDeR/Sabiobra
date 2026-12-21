import { CARD_FIELD_LABEL, type CardField, freeLabel, MAX_CARD_FIELDS, meaningOf } from '@sabiobra/contracts';
import type { SuggestedField } from '@sabiobra/text-writer';

const MAX_LINKS = 10;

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

const isLink = (field: CardField) => meaningOf(field.label, field.value) === 'link';

/** The field a proposal would change: the one that means the same, else the one of its name. */
function target(fields: readonly CardField[], field: SuggestedField): number {
  if (field.kind === 'card') {
    const meaning = fields.findIndex((kept) => meaningOf(kept.label, kept.value) === field.key);
    return meaning >= 0 ? meaning : fields.findIndex((kept) => same(kept.label, CARD_FIELD_LABEL[field.key]));
  }
  return fields.findIndex((kept) => same(kept.label, field.label));
}

const suggestedValue = (field: SuggestedField) => (field.kind === 'link' ? field.url : field.value);

/** The proposals worth showing: what the fields already hold is left out. */
export function suggestionRows(fields: readonly CardField[], suggested: readonly SuggestedField[]): SuggestionRow[] {
  return suggested.flatMap((field): SuggestionRow[] => {
    const value = suggestedValue(field);
    if (field.kind === 'link' && fields.some((kept) => isLink(kept) && address(kept.value) === address(value))) return [];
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
    if (next.length >= MAX_CARD_FIELDS) continue;
    if (field.kind === 'link' && next.filter(isLink).length >= MAX_LINKS) continue;
    const label = field.kind === 'card' ? CARD_FIELD_LABEL[field.key] : field.label;
    next.push({ label: freeLabel(next, label), value });
  }
  return next;
}
