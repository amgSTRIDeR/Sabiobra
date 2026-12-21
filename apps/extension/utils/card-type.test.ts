import { describe, expect, it } from 'vitest';
import { autoType, guessType } from './card-type';

describe('guessType', () => {
  it.each([
    ['Contact', 'robin@example.com', 'email'],
    ['Portfolio', 'https://robin.example', 'link'],
    ['Instagram', 'www.instagram.com/robin', 'link'],
    ['Start', '2027-02-01', 'availableFrom'],
  ] as const)('reads %s = %s as %s by the shape of its value', (label, value, type) => {
    expect(guessType(label, value, [])).toBe(type);
  });

  it.each([
    ['E-mail', 'email'],
    ['Correo electrónico', 'email'],
    ['Почта', 'email'],
    ['Phone', 'phone'],
    ['Teléfono', 'phone'],
    ['Мобильный телефон', 'phone'],
    ['Full name', 'fullName'],
    ['Nombre completo', 'fullName'],
    ['ФИО', 'fullName'],
    ['City', 'city'],
    ['Ciudad', 'city'],
    ['Город', 'city'],
    ['Country', 'country'],
    ['País', 'country'],
    ['Work permit', 'workAuthorization'],
    ['Visa sponsorship', 'needsSponsorship'],
    ['Willing to relocate', 'willingToRelocate'],
    ['Notice period', 'noticePeriod'],
    ['Expected salary', 'salaryExpectation'],
    ['Зарплата', 'salaryExpectation'],
  ] as const)('reads the name %s as %s', (label, type) => {
    expect(guessType(label, '', [])).toBe(type);
  });

  it('leaves names it does not know, and names that only hold a known word, without a type', () => {
    expect(guessType('Pronouns', 'they/them', [])).toBeUndefined();
    expect(guessType('Company name', 'Example Corp', [])).toBeUndefined();
    expect(guessType('Gallery city', 'Lisbon', [])).toBeUndefined();
  });

  // A number may be an ID: a phone is never guessed from digits alone.
  it('does not read digits as a phone', () => {
    expect(guessType('Number', '+56 9 1234 5678', [])).toBeUndefined();
  });

  it('gives no type another field holds, links aside', () => {
    expect(guessType('Work email', 'work@example.com', ['email'])).toBeUndefined();
    expect(guessType('Second site', 'https://two.example', ['link'])).toBe('link');
  });
});

describe('autoType', () => {
  it('gives a field without a type the one it most likely has, and https:// to a www address', () => {
    expect(autoType({ label: 'Instagram', value: 'www.instagram.com/robin' }, [])).toEqual({
      label: 'Instagram',
      value: 'https://www.instagram.com/robin',
      type: 'link',
    });
    expect(autoType({ label: 'Почта', value: 'robin@example.com' }, [])).toEqual({
      label: 'Почта',
      value: 'robin@example.com',
      type: 'email',
    });
  });

  it('leaves a typed field, and one it cannot tell, as they are', () => {
    const typed = { label: 'Contact', value: 'robin@example.com', type: 'city' as const };
    expect(autoType(typed, [])).toBe(typed);
    const plain = { label: 'Pronouns', value: 'they/them' };
    expect(autoType(plain, [])).toBe(plain);
  });

  it('does not count the field itself as holding its type', () => {
    const fields = [{ label: 'Email', value: 'robin@example.com' }];
    expect(autoType(fields[0]!, fields).type).toBe('email');
  });
});
