import type { CardField, CardFieldType } from '@sabiobra/contracts';

/**
 * The names a field of each type goes by, in the languages forms come in most. A name matches as a
 * whole, not a word of it: "Company name" is not a person's name, "Gallery city" not where one lives.
 */
const NAMES: Record<Exclude<CardFieldType, 'link' | 'availableFrom'>, string[]> = {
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

const BY_NAME = new Map<string, CardFieldType>(
  Object.entries(NAMES).flatMap(([type, names]) =>
    names.map((name): [string, CardFieldType] => [words(name), type as CardFieldType]),
  ),
);

/** The type its value shows: an email address, a web address or a date. A phone never, as an ID looks the same. */
function typeOfValue(value: string): CardFieldType | undefined {
  const text = value.trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return 'email';
  if (/^(https?:\/\/|www\.)\S+$/i.test(text)) return 'link';
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return 'availableFrom';
  return undefined;
}

/**
 * The type a field the user adds most likely has, from its value first, then its name; none when
 * unsure or when another field holds that type already (links aside). The user can change it.
 */
export function guessType(label: string, value: string, taken: readonly CardFieldType[]): CardFieldType | undefined {
  const type = typeOfValue(value) ?? BY_NAME.get(words(label));
  if (type === undefined) return undefined;
  return type !== 'link' && taken.includes(type) ? undefined : type;
}

/** A field without a type with the one it most likely has among the fields; a www address gets https://. */
export function autoType(field: CardField, fields: readonly CardField[]): CardField {
  if (field.type !== undefined) return field;
  const taken = fields.flatMap((other) => (other === field || other.type === undefined ? [] : [other.type]));
  const type = guessType(field.label, field.value, taken);
  if (type === undefined) return field;
  const value = type === 'link' && /^www\./i.test(field.value.trim()) ? `https://${field.value.trim()}` : field.value;
  return { ...field, value, type };
}
