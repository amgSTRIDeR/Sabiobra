import { EMPTY_FORM_CARD, type FormCard, formCardSchema } from './form-card';
import { z } from './zod';

/**
 * The types a field of Autofill data may have (ADR 0011). A type tells Autofill and the letter header
 * what the value is, whatever the user names the field; a field without one is filled by its name.
 */
export const CARD_FIELD_TYPES = [
  'fullName',
  'email',
  'phone',
  'city',
  'country',
  'workAuthorization',
  'needsSponsorship',
  'willingToRelocate',
  'noticePeriod',
  'availableFrom',
  'salaryExpectation',
  'link',
] as const;
export type CardFieldType = (typeof CARD_FIELD_TYPES)[number];
type ValueType = Exclude<CardFieldType, 'link'>;

/** The name a field of each type gets when a card saved before, or a suggestion, brings it. */
export const CARD_FIELD_LABEL: Record<ValueType, string> = {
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

const VALUE_TYPES = Object.keys(CARD_FIELD_LABEL) as ValueType[];
const MAX_LINKS = 10;
const MAX_UNTYPED = 30;

const cardFieldSchema = z.strictObject({
  label: z.string().trim().min(1, 'Name the field').max(60),
  value: z.string().trim().min(1, 'Fill it in, or remove the field').max(2_000),
  type: z.enum(CARD_FIELD_TYPES).optional(),
});
export type CardField = z.infer<typeof cardFieldSchema>;

const linkUrl = formCardSchema.shape.links.element.shape;

/**
 * Autofill data as the user keeps it: fields with a name and a value, in their order. Each value is
 * checked as its type wants it (an email, an https link, a calendar date, yes or no); a type is used
 * once, links aside, and names do not repeat.
 */
export const cardFieldsSchema = z
  .array(cardFieldSchema)
  .max(VALUE_TYPES.length + MAX_LINKS + MAX_UNTYPED)
  .superRefine((fields, context) => {
    const names = new Set<string>();
    const types = new Set<CardFieldType>();
    fields.forEach((field, index) => {
      const name = field.label.toLowerCase();
      if (names.has(name)) context.addIssue({ code: 'custom', path: [index, 'label'], message: 'Another field has this name' });
      names.add(name);
      if (field.type === undefined) {
        if (field.value.length > 500)
          context.addIssue({ code: 'custom', path: [index, 'value'], message: 'At most 500 characters' });
        return;
      }
      if (field.type !== 'link' && types.has(field.type)) {
        context.addIssue({ code: 'custom', path: [index, 'type'], message: 'Another field already holds this' });
      }
      types.add(field.type);
      const checks =
        field.type === 'link'
          ? [linkUrl.url.safeParse(field.value), linkUrl.label.safeParse(field.label)]
          : [formCardSchema.shape[field.type].safeParse(field.value)];
      const [value, label] = checks;
      if (value && !value.success) {
        context.addIssue({ code: 'custom', path: [index, 'value'], message: value.error.issues[0]?.message ?? 'Invalid value' });
      }
      if (label && !label.success) context.addIssue({ code: 'custom', path: [index, 'label'], message: 'At most 50 characters' });
    });
    const count = (typed: boolean) => fields.filter((field) => (typed ? field.type === 'link' : field.type === undefined)).length;
    if (count(true) > MAX_LINKS) context.addIssue({ code: 'custom', path: [], message: `At most ${MAX_LINKS} links` });
    if (count(false) > MAX_UNTYPED)
      context.addIssue({ code: 'custom', path: [], message: `At most ${MAX_UNTYPED} fields of your own` });
  });

/** The name, numbered when another field has it already: "Site", then "Site 2". */
export function freeLabel(fields: readonly Pick<CardField, 'label'>[], label: string): string {
  const taken = new Set(fields.map((field) => field.label.toLowerCase()));
  let free = label;
  for (let n = 2; taken.has(free.toLowerCase()); n++) free = `${label.slice(0, 45)} ${n}`;
  return free;
}

/** The values Autofill and the letter header read, by type: links and untyped fields as they are. */
export function formValues(fields: readonly CardField[]): FormCard {
  const card: FormCard = { ...EMPTY_FORM_CARD, links: [], custom: [] };
  for (const { label, value, type } of fields) {
    if (type === undefined) card.custom.push({ label, value });
    else if (type === 'link') card.links.push({ label, url: value });
    else if (type === 'needsSponsorship' || type === 'willingToRelocate') card[type] = value === 'yes' ? 'yes' : 'no';
    else card[type] = value;
  }
  return card;
}

/** A card saved before, as fields: the values given, under the names the card showed, then links and own fields. */
export function fieldsFromCard(card: FormCard): CardField[] {
  const typed = VALUE_TYPES.flatMap((type): CardField[] => {
    const value = card[type];
    return value === null || value === '' ? [] : [{ label: CARD_FIELD_LABEL[type], value, type }];
  });
  const fields = [
    ...typed,
    ...card.links.map((link): CardField => ({ label: link.label, value: link.url, type: 'link' })),
    ...card.custom.map((own): CardField => ({ label: own.label, value: own.value })),
  ];
  // The card let links share a name and an own field take a usual one's: a number sets them apart.
  const kept: CardField[] = [];
  for (const field of fields) kept.push({ ...field, label: freeLabel(kept, field.label) });
  return kept;
}
