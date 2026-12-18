import { EMPTY_FORM_CARD, type FormCard } from '@sabiobra/contracts';
import { describe, expect, it } from 'vitest';
import { cardHeader } from './letter-header';

/** Synthetic data: no real person (PROJECT.md §14.4). */
const card: FormCard = {
  ...EMPTY_FORM_CARD,
  fullName: 'Jordan Rivera',
  email: 'jordan@example.com',
  phone: '+351 900 000 000',
  city: 'Lisbon',
  country: 'Portugal',
  links: [
    { label: 'GitHub', url: 'https://github.com/jrivera' },
    { label: 'Portfolio', url: 'https://jrivera.example.com' },
  ],
};

describe('cardHeader', () => {
  it('puts the name over the place, the contacts and the links, each with its link', () => {
    expect(cardHeader(card)).toEqual({
      name: 'Jordan Rivera',
      lines: [
        [{ text: 'Lisbon, Portugal' }],
        [
          { text: 'jordan@example.com', link: 'mailto:jordan@example.com' },
          { text: ' · ' },
          { text: '+351 900 000 000', link: 'tel:+351900000000' },
        ],
        [
          { text: 'GitHub', link: 'https://github.com/jrivera' },
          { text: ' · ' },
          { text: 'Portfolio', link: 'https://jrivera.example.com' },
        ],
      ],
    });
  });

  it('leaves out what the card does not hold', () => {
    expect(cardHeader({ ...EMPTY_FORM_CARD, fullName: 'Jordan Rivera', country: 'Portugal', phone: '+351 1' })).toEqual({
      name: 'Jordan Rivera',
      lines: [[{ text: 'Portugal' }], [{ text: '+351 1', link: 'tel:+3511' }]],
    });
  });

  it('asks for the name with a placeholder when the card has none or cannot be read', () => {
    expect(cardHeader(EMPTY_FORM_CARD)).toEqual({ name: '[[your name]]', lines: [] });
    expect(cardHeader(null)).toEqual({ name: '[[your name]]', lines: [] });
  });
});
