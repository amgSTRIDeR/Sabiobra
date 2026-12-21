import { describe, expect, it } from 'vitest';
import { EMPTY_FORM_CARD, formCardSchema } from './form-card';

const valid = {
  fullName: 'Jordan Rivera',
  email: 'jordan@example.com',
  phone: '+598 99 123 456',
  links: [{ label: 'GitHub', url: 'https://github.com/example' }],
  city: 'Montevideo',
  country: 'Uruguay',
  workAuthorization: 'Uruguayan citizen; may work in Uruguay',
  needsSponsorship: 'no',
  willingToRelocate: null,
  noticePeriod: '1 month',
  availableFrom: '2027-02-01',
  salaryExpectation: 'USD 5,000 per month',
};

describe('formCardSchema', () => {
  // The usual fields are a template: the user removes the ones they never give.
  it('keeps the usual fields the user removed, empty', () => {
    const card = { ...valid, noticePeriod: '', availableFrom: null, hidden: ['noticePeriod', 'availableFrom'] };
    expect(formCardSchema.parse(card).hidden).toEqual(['noticePeriod', 'availableFrom']);
  });

  it('keeps own fields: a label and a value each, trimmed', () => {
    const custom = [{ label: ' Instagram handle ', value: ' @robin.paints ' }];
    expect(formCardSchema.parse({ ...valid, custom }).custom).toEqual([{ label: 'Instagram handle', value: '@robin.paints' }]);
  });

  it('accepts a filled card and the empty default', () => {
    // A card saved before own fields has none.
    expect(formCardSchema.parse(valid)).toEqual({ ...valid, custom: [], hidden: [] });
    expect(formCardSchema.parse(EMPTY_FORM_CARD)).toEqual(EMPTY_FORM_CARD);
  });

  it('trims text values', () => {
    expect(formCardSchema.parse({ ...valid, city: '  Montevideo ', email: ' jordan@example.com ' })).toMatchObject({
      city: 'Montevideo',
      email: 'jordan@example.com',
    });
  });

  it.each([
    ['an invalid email', { ...valid, email: 'jordan at example' }],
    ['letters in the phone', { ...valid, phone: 'call me' }],
    ['a link that is not https', { ...valid, links: [{ label: 'Site', url: 'http://example.com' }] }],
    ['a javascript link', { ...valid, links: [{ label: 'Site', url: 'javascript:alert(1)' }] }],
    ['a link without a label', { ...valid, links: [{ label: ' ', url: 'https://example.com' }] }],
    ['more than 10 links', { ...valid, links: Array.from({ length: 11 }, () => valid.links[0]) }],
    ['a sponsorship answer other than yes or no', { ...valid, needsSponsorship: 'maybe' }],
    ['a date that is not a calendar date', { ...valid, availableFrom: '2027-02-30' }],
    ['a date with a time', { ...valid, availableFrom: '2027-02-01T10:00:00Z' }],
    ['a name over 100 characters', { ...valid, fullName: 'x'.repeat(101) }],
    ['work authorization over 300 characters', { ...valid, workAuthorization: 'x'.repeat(301) }],
    ['a missing field', { ...valid, city: undefined }],
    ['a removed field the card does not have', { ...valid, hidden: ['password'] }],
    ['a removed field that still holds a value', { ...valid, hidden: ['city'] }],
    ['a field removed twice', { ...valid, city: '', hidden: ['city', 'city'] }],
    ['an own field without a label', { ...valid, custom: [{ label: ' ', value: 'Lisbon' }] }],
    ['an own field without a value', { ...valid, custom: [{ label: 'Pronouns', value: '' }] }],
    [
      'more than 30 own fields',
      { ...valid, custom: Array.from({ length: 31 }, (_, i) => ({ label: `Field ${i}`, value: 'x' })) },
    ],
    [
      'own fields with the same label',
      {
        ...valid,
        custom: [
          { label: 'Pronouns', value: 'they' },
          { label: 'pronouns ', value: 'she' },
        ],
      },
    ],
    // Never part of the card: the form engine does not handle them (PROJECT.md §10.6).
    ['a password', { ...valid, password: 'x' }],
  ])('rejects %s', (_case, input) => {
    expect(formCardSchema.safeParse(input).success).toBe(false);
  });
});
