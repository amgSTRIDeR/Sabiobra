import { describe, expect, it } from 'vitest';
import { EMPTY_FORM_CARD, type FormCard } from './form-card';
import { fieldsFromCard, type CardField, cardFieldsSchema, formValues } from './card-fields';

/** Synthetic data: no real person (PROJECT.md §14.4). */
const fields: CardField[] = [
  { label: 'Name', value: 'Jordan Rivera', type: 'fullName' },
  { label: 'E-mail', value: 'jordan@example.com', type: 'email' },
  { label: 'GitHub', value: 'https://github.com/jordan-example', type: 'link' },
  { label: 'Needs a visa', value: 'no', type: 'needsSponsorship' },
  { label: 'Pronouns', value: 'they/them' },
];

describe('cardFieldsSchema', () => {
  it('keeps fields with a name, a value and an optional type, trimmed', () => {
    expect(cardFieldsSchema.parse([{ label: ' Pronouns ', value: ' they/them ' }])).toEqual([
      { label: 'Pronouns', value: 'they/them' },
    ]);
    expect(cardFieldsSchema.parse(fields)).toEqual(fields);
  });

  it.each([
    ['a field without a name', [{ label: ' ', value: 'x' }], '0.label'],
    ['a field without a value', [{ label: 'City', value: '' }], '0.value'],
    ['an invalid email', [{ label: 'Email', value: 'jordan at example', type: 'email' }], '0.value'],
    ['letters in a phone', [{ label: 'Phone', value: 'call me', type: 'phone' }], '0.value'],
    ['a link that is not https', [{ label: 'Site', value: 'http://example.com', type: 'link' }], '0.value'],
    ['a yes/no answer other than yes or no', [{ label: 'Relocate', value: 'maybe', type: 'willingToRelocate' }], '0.value'],
    ['a date that is not a calendar date', [{ label: 'From', value: '2027-02-30', type: 'availableFrom' }], '0.value'],
    ['an untyped value over 500 characters', [{ label: 'Bio', value: 'x'.repeat(501) }], '0.value'],
    [
      'two fields of one type',
      [
        { label: 'Email', value: 'a@example.com', type: 'email' },
        { label: 'Work email', value: 'b@example.com', type: 'email' },
      ],
      '1.type',
    ],
    [
      'two fields with one name',
      [
        { label: 'Pronouns', value: 'they' },
        { label: 'pronouns ', value: 'she' },
      ],
      '1.label',
    ],
    ['a type the card does not have', [{ label: 'Password', value: 'x', type: 'password' }], '0.type'],
  ])('rejects %s, at its path', (_case, input, path) => {
    const parsed = cardFieldsSchema.safeParse(input);
    expect(parsed.success).toBe(false);
    expect(parsed.error?.issues.map((issue) => issue.path.join('.'))).toContain(path);
  });

  it('keeps within 10 links and 30 untyped fields', () => {
    const links = Array.from({ length: 11 }, (_, i) => ({ label: `L${i}`, value: `https://example.com/${i}`, type: 'link' }));
    const own = Array.from({ length: 31 }, (_, i) => ({ label: `F${i}`, value: 'x' }));
    expect(cardFieldsSchema.safeParse(links).success).toBe(false);
    expect(cardFieldsSchema.safeParse(own).success).toBe(false);
  });
});

describe('formValues', () => {
  it('gives Autofill and the letter header the values by type, links and untyped fields as they are', () => {
    expect(formValues(fields)).toEqual({
      ...EMPTY_FORM_CARD,
      fullName: 'Jordan Rivera',
      email: 'jordan@example.com',
      needsSponsorship: 'no',
      links: [{ label: 'GitHub', url: 'https://github.com/jordan-example' }],
      custom: [{ label: 'Pronouns', value: 'they/them' }],
    });
    expect(formValues([])).toEqual(EMPTY_FORM_CARD);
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
      { label: 'Full name', value: 'Jordan Rivera', type: 'fullName' },
      { label: 'Phone', value: '+598 99 123 456', type: 'phone' },
      { label: 'Willing to relocate', value: 'yes', type: 'willingToRelocate' },
      { label: 'Available from', value: '2027-02-01', type: 'availableFrom' },
      { label: 'LinkedIn', value: 'https://www.linkedin.com/in/jordan-example', type: 'link' },
      { label: 'English level', value: 'C1' },
    ]);
    expect(cardFieldsSchema.parse(converted)).toEqual(converted);
    expect(formValues(converted)).toEqual(card);
  });
});

describe('fieldsFromCard with names that repeat', () => {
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
