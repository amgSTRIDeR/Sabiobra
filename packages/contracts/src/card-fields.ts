import { EMPTY_FORM_CARD, type FormCard, formCardSchema } from './form-card';
import { z } from './zod';

/**
 * What a field of Autofill data means to Autofill and the letter header (ADR 0011). Fields have no
 * stored type: code reads the meaning from the value's shape and the field's name each time, and a
 * field it cannot read is the user's own, filled by its name or where the model points a question to it.
 */
export const CARD_MEANINGS = [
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
export type CardMeaning = (typeof CARD_MEANINGS)[number];
type ValueMeaning = Exclude<CardMeaning, 'link'>;

/** The name a field gets when a card saved before, or a suggestion, brings it. */
export const CARD_FIELD_LABEL: Record<ValueMeaning, string> = {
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

/**
 * The names a field of each meaning goes by, in the languages forms come in most. A name matches as
 * a whole, not a word of it: "Company name" is not a person's name, "Gallery city" not where one lives.
 */
const NAMES: Record<Exclude<CardMeaning, 'link'>, string[]> = {
  fullName: [
    'name',
    'full name',
    'nombre',
    'nombre completo',
    'nome',
    'nome completo',
    'nom',
    'nom complet',
    'имя',
    'фио',
    'полное имя',
    'имя и фамилия',
  ],
  email: [
    'email',
    'e mail',
    'mail',
    'email address',
    'correo',
    'correo electronico',
    'e mail address',
    'courriel',
    'почта',
    'электронная почта',
    'емейл',
  ],
  phone: [
    'phone',
    'phone number',
    'telephone',
    'mobile',
    'mobile phone',
    'cell',
    'cell phone',
    'telefono',
    'celular',
    'movil',
    'telefone',
    'telephone portable',
    'telefon',
    'handy',
    'телефон',
    'мобильный телефон',
    'номер телефона',
  ],
  city: ['city', 'town', 'ciudad', 'cidade', 'ville', 'stadt', 'город'],
  country: ['country', 'pais', 'pays', 'land', 'страна'],
  workAuthorization: [
    'work authorization',
    'work authorisation',
    'work permit',
    'right to work',
    'permiso de trabajo',
    'разрешение на работу',
  ],
  needsSponsorship: ['visa sponsorship', 'sponsorship', 'needs visa sponsorship', 'visa', 'виза'],
  willingToRelocate: ['relocation', 'relocate', 'willing to relocate', 'переезд', 'готов к переезду'],
  availableFrom: [
    'available from',
    'start date',
    'availability',
    'fecha de inicio',
    'disponibilidad',
    'дата выхода',
    'готов приступить',
  ],
  noticePeriod: ['notice period', 'notice', 'preaviso', 'срок уведомления'],
  salaryExpectation: [
    'salary',
    'expected salary',
    'salary expectation',
    'salary expectations',
    'desired salary',
    'salario',
    'expectativa salarial',
    'salaire',
    'зарплата',
    'ожидаемая зарплата',
  ],
};

const OPENERS = /^(your|my|tu|su|seu|sua|votre|ваш|ваша|твой|твоя|мой|моя) /;

/** A name as words: lower case, no accents or marks, no "your" in front. */
function words(label: string): string {
  return label
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(OPENERS, '');
}

const BY_NAME = new Map<string, ValueMeaning>(
  Object.entries(NAMES).flatMap(([meaning, names]) =>
    names.map((name): [string, ValueMeaning] => [words(name), meaning as ValueMeaning]),
  ),
);

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const WEB = /^https:\/\/\S+$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
// Yes and no as forms and people write them, in the languages forms come in most.
const YES = new Set(['yes', 'y', 'да', 'si', 'sí', 'sim', 'oui', 'ja', 'tak', 'так', 'sì']);
const NO = new Set(['no', 'n', 'нет', 'não', 'nao', 'non', 'nein', 'nie', 'ні']);

/** Whether a text answers yes or no, by its first word: "Yes, I can", "нет", "Sí". */
export function yesNoAnswer(text: string): 'yes' | 'no' | null {
  const first =
    text
      .trim()
      .toLowerCase()
      .split(/[\s,.;:!—–-]+/)[0] ?? '';
  return YES.has(first) ? 'yes' : NO.has(first) ? 'no' : null;
}

/**
 * What a field means: an email address, an https address or a date by the value's shape; else what
 * its name says, when the value fits it. A phone is never read from digits alone, as an ID looks the same.
 */
export function meaningOf(label: string, value: string): CardMeaning | undefined {
  const text = value.trim();
  if (EMAIL.test(text)) return 'email';
  if (WEB.test(text)) return 'link';
  if (DATE.test(text) && formCardSchema.shape.availableFrom.safeParse(text).success) return 'availableFrom';
  const named = BY_NAME.get(words(label));
  if (named === undefined) return undefined;
  if (named === 'email' || named === 'availableFrom') return undefined;
  if (named === 'needsSponsorship' || named === 'willingToRelocate') return yesNoAnswer(text) === null ? undefined : named;
  return formCardSchema.shape[named].safeParse(text).success ? named : undefined;
}

const cardFieldSchema = z.object({
  label: z.string().trim().min(1, 'Name the field').max(60),
  value: z.string().trim().min(1, 'Fill it in, or remove the field').max(500),
});
export type CardField = z.infer<typeof cardFieldSchema>;

export const MAX_CARD_FIELDS = 40;

/**
 * Autofill data as the user keeps it: fields with a name and a value, in their order; names do not
 * repeat, and a web address is https. Anything else a stored field has is dropped.
 */
export const cardFieldsSchema = z
  .array(cardFieldSchema)
  .max(MAX_CARD_FIELDS)
  .superRefine((fields, context) => {
    const names = new Set<string>();
    fields.forEach((field, index) => {
      const name = field.label.toLowerCase();
      if (names.has(name)) context.addIssue({ code: 'custom', path: [index, 'label'], message: 'Another field has this name' });
      names.add(name);
      if (/^http:\/\//i.test(field.value)) {
        context.addIssue({ code: 'custom', path: [index, 'value'], message: 'Use the https:// address' });
      }
    });
  });

/** The name, numbered when another field has it already: "Site", then "Site 2". */
export function freeLabel(fields: readonly Pick<CardField, 'label'>[], label: string): string {
  const taken = new Set(fields.map((field) => field.label.toLowerCase()));
  let free = label;
  for (let n = 2; taken.has(free.toLowerCase()); n++) free = `${label.slice(0, 45)} ${n}`;
  return free;
}

/**
 * The values Autofill and the letter header read, by what each field means; the first field of a
 * meaning wins, and the others, like fields of no meaning, are the user's own. Up to 10 links.
 */
export function formValues(fields: readonly CardField[]): FormCard {
  const card: FormCard = { ...EMPTY_FORM_CARD, links: [], custom: [] };
  const taken = new Set<CardMeaning>();
  for (const { label, value } of fields) {
    const meaning = meaningOf(label, value);
    if (meaning === 'link' && card.links.length < 10 && label.length <= 50) {
      card.links.push({ label, url: value });
    } else if (meaning !== undefined && meaning !== 'link' && !taken.has(meaning)) {
      taken.add(meaning);
      if (meaning === 'needsSponsorship' || meaning === 'willingToRelocate') {
        card[meaning] = yesNoAnswer(value);
      } else card[meaning] = value;
    } else card.custom.push({ label, value });
  }
  return card;
}

/** A card saved before, as fields: the values given, under the names the card showed, then links and own fields. */
export function fieldsFromCard(card: FormCard): CardField[] {
  const given = (Object.keys(CARD_FIELD_LABEL) as ValueMeaning[]).flatMap((meaning): CardField[] => {
    const value = card[meaning];
    return value === null || value === '' ? [] : [{ label: CARD_FIELD_LABEL[meaning], value }];
  });
  const fields = [
    ...given,
    ...card.links.map((link): CardField => ({ label: link.label, value: link.url })),
    ...card.custom.map((own): CardField => ({ label: own.label, value: own.value })),
  ];
  // The card let links share a name and an own field take a usual one's: a number sets them apart.
  const kept: CardField[] = [];
  for (const field of fields) kept.push({ ...field, label: freeLabel(kept, field.label) });
  return kept;
}
