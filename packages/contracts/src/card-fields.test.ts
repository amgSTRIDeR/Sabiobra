import { describe, expect, it } from 'vitest';
import { type CardField, cardFieldsSchema, fieldsFromCard, formValues, freeLabel, meaningOf, yesNoAnswer } from './card-fields';
import { EMPTY_FORM_CARD, type FormCard } from './form-card';

/** Synthetic data: no real person (PROJECT.md §14.4). */
describe('meaningOf', () => {
  it.each([
    ['Contact', 'robin@example.com', 'email'],
    ['Portfolio', 'https://robin.example', 'link'],
    ['Start', '2027-02-01', 'availableFrom'],
  ] as const)('reads %s = %s as %s by the shape of its value', (label, value, meaning) => {
    expect(meaningOf(label, value)).toBe(meaning);
  });

  it.each([
    ['E-mail', 'robin@example.com', 'email'],
    ['Почта', 'robin@example.com', 'email'],
    ['Teléfono', '+56 9 1234 5678', 'phone'],
    ['Мобильный телефон', '+7 900 000-00-00', 'phone'],
    ['Full name', 'Robin Sample', 'fullName'],
    ['ФИО', 'Робин Сэмпл', 'fullName'],
    ['Ciudad', 'Valparaíso', 'city'],
    ['Город', 'Вальпараисо', 'city'],
    ['País', 'Chile', 'country'],
    ['Work permit', 'Chilean citizen', 'workAuthorization'],
    ['Visa sponsorship', 'no', 'needsSponsorship'],
    ['Willing to relocate', 'Yes', 'willingToRelocate'],
    ['Notice period', '1 month', 'noticePeriod'],
    ['Зарплата', 'USD 3,000', 'salaryExpectation'],
  ] as const)('reads the name %s as %s', (label, value, meaning) => {
    expect(meaningOf(label, value)).toBe(meaning);
  });

  it('leaves a field whose value does not fit what its name says as the user own', () => {
    expect(meaningOf('Email', 'see my site')).toBeUndefined();
    expect(meaningOf('Phone', 'ask me')).toBeUndefined();
    expect(meaningOf('Visa sponsorship', 'only for the EU')).toBeUndefined();
  });

  it('leaves names it does not know, and names that only hold a known word, as the user own', () => {
    expect(meaningOf('Pronouns', 'they/them')).toBeUndefined();
    expect(meaningOf('Company name', 'Example Corp')).toBeUndefined();
    expect(meaningOf('Gallery city', 'Lisbon')).toBeUndefined();
  });

  // A number may be an ID: a phone is never read from digits alone.
  it('does not read digits as a phone', () => {
    expect(meaningOf('Number', '+56 9 1234 5678')).toBeUndefined();
  });
});

describe('cardFieldsSchema', () => {
  it('keeps fields with a name and a value, trimmed, and drops anything else', () => {
    expect(cardFieldsSchema.parse([{ label: ' Pronouns ', value: ' they/them ', type: 'email' }])).toEqual([
      { label: 'Pronouns', value: 'they/them' },
    ]);
  });

  it.each([
    ['a field without a name', [{ label: ' ', value: 'x' }], '0.label'],
    ['a field without a value', [{ label: 'City', value: '' }], '0.value'],
    ['a value over 500 characters', [{ label: 'Bio', value: 'x'.repeat(501) }], '0.value'],
    ['a web address that is not https', [{ label: 'Site', value: 'http://example.com' }], '0.value'],
    [
      'two fields with one name',
      [
        { label: 'Pronouns', value: 'they' },
        { label: 'pronouns ', value: 'she' },
      ],
      '1.label',
    ],
  ])('rejects %s, at its path', (_case, input, path) => {
    const parsed = cardFieldsSchema.safeParse(input);
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues.map((issue) => issue.path.join('.'))).toContain(path);
  });

  it('keeps within 40 fields', () => {
    const many = Array.from({ length: 41 }, (_, i) => ({ label: `F${i}`, value: 'x' }));
    expect(cardFieldsSchema.safeParse(many).success).toBe(false);
  });
});

describe('formValues', () => {
  const fields: CardField[] = [
    { label: 'Name', value: 'Jordan Rivera' },
    { label: 'Contact', value: 'jordan@example.com' },
    { label: 'Work email', value: 'work@example.com' },
    { label: 'GitHub', value: 'https://github.com/jordan-example' },
    { label: 'Needs a visa', value: 'No' },
    { label: 'Pronouns', value: 'they/them' },
  ];

  it('gives Autofill and the letter header what each field means; the first of a meaning wins, the others stay own fields', () => {
    expect(formValues(fields)).toEqual({
      ...EMPTY_FORM_CARD,
      fullName: 'Jordan Rivera',
      email: 'jordan@example.com',
      links: [{ label: 'GitHub', url: 'https://github.com/jordan-example' }],
      custom: [
        { label: 'Work email', value: 'work@example.com' },
        { label: 'Needs a visa', value: 'No' },
        { label: 'Pronouns', value: 'they/them' },
      ],
    });
    expect(formValues([])).toEqual(EMPTY_FORM_CARD);
  });

  it('reads yes and no in any case and in the languages forms come in', () => {
    expect(formValues([{ label: 'Visa sponsorship', value: 'No' }]).needsSponsorship).toBe('no');
    expect(formValues([{ label: 'Готов к переезду', value: 'да' }]).willingToRelocate).toBe('yes');
    expect(formValues([{ label: 'Visa', value: 'Não' }]).needsSponsorship).toBe('no');
  });
});

describe('fieldsFromCard', () => {
  it('turns a card saved before into fields with the names it showed, and back without loss', () => {
    const card: FormCard = {
      ...EMPTY_FORM_CARD,
      fullName: 'Jordan Rivera',
      phone: '+598 99 123 456',
      availableFrom: '2027-02-01',
      willingToRelocate: 'yes',
      links: [{ label: 'LinkedIn', url: 'https://www.linkedin.com/in/jordan-example' }],
      custom: [{ label: 'English level', value: 'C1' }],
    };
    const converted = fieldsFromCard(card);
    expect(converted).toEqual([
      { label: 'Full name', value: 'Jordan Rivera' },
      { label: 'Phone', value: '+598 99 123 456' },
      { label: 'Willing to relocate', value: 'yes' },
      { label: 'Available from', value: '2027-02-01' },
      { label: 'LinkedIn', value: 'https://www.linkedin.com/in/jordan-example' },
      { label: 'English level', value: 'C1' },
    ]);
    expect(cardFieldsSchema.parse(converted)).toEqual(converted);
    expect(formValues(converted)).toEqual(card);
  });

  it('numbers a repeated name, since the card allowed links of one name and an own field named as a usual one', () => {
    const card: FormCard = {
      ...EMPTY_FORM_CARD,
      city: 'Lisbon',
      links: [
        { label: 'Site', url: 'https://one.example' },
        { label: 'Site', url: 'https://two.example' },
      ],
      custom: [{ label: 'city', value: 'Porto' }],
    };
    const converted = fieldsFromCard(card);
    expect(converted.map((field) => field.label)).toEqual(['City', 'Site', 'Site 2', 'city 2']);
    expect(cardFieldsSchema.safeParse(converted).success).toBe(true);
  });
});

describe('freeLabel', () => {
  it('numbers a name another field has', () => {
    expect(freeLabel([{ label: 'Site' }, { label: 'site 2' }], 'Site')).toBe('Site 3');
    expect(freeLabel([], 'Site')).toBe('Site');
  });
});

describe('yesNoAnswer', () => {
  it.each([
    ['Yes', 'yes'],
    ['да', 'yes'],
    ['Sí', 'yes'],
    ['Oui', 'yes'],
    ['Yes, I can', 'yes'],
    ['нет', 'no'],
    ['Não', 'no'],
    ['Nein', 'no'],
    ['No, I cannot', 'no'],
    ['Maybe', null],
    ['Norway', null],
  ] as const)('reads %s as %s by its first word', (text, answer) => {
    expect(yesNoAnswer(text)).toBe(answer);
  });
});
