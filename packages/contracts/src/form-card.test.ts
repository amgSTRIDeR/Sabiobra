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
  it('accepts a filled card and the empty default', () => {
    expect(formCardSchema.parse(valid)).toEqual(valid);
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
    // Never part of the card: the form engine does not handle them (PROJECT.md §10.6).
    ['a password', { ...valid, password: 'x' }],
  ])('rejects %s', (_case, input) => {
    expect(formCardSchema.safeParse(input).success).toBe(false);
  });
});
