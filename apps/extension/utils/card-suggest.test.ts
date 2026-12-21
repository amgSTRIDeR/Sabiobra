import { EMPTY_FORM_CARD, type FormCard } from '@sabiobra/contracts';
import type { SuggestedField } from '@sabiobra/text-writer';
import { describe, expect, it } from 'vitest';
import { addSuggestions, suggestionRows } from './card-suggest';

/** Synthetic data: no real person (PROJECT.md §14.4). */
const card: FormCard = {
  ...EMPTY_FORM_CARD,
  fullName: 'Robin Sample',
  city: 'Santiago',
  links: [{ label: 'Instagram', url: 'https://www.instagram.com/robin.paints' }],
  custom: [{ label: 'Gallery', value: 'Sala Sur' }],
};

const fields: SuggestedField[] = [
  { kind: 'card', key: 'fullName', value: 'Robin Sample' },
  { kind: 'card', key: 'city', value: 'Valparaíso' },
  { kind: 'card', key: 'email', value: 'robin@example.com' },
  { kind: 'link', label: 'Instagram', url: 'https://instagram.com/robin.paints/' },
  { kind: 'link', label: 'Site', url: 'https://robin.example' },
  { kind: 'own', label: 'gallery', value: 'Sala Norte' },
  { kind: 'own', label: 'English level', value: 'B2' },
];

describe('suggestionRows', () => {
  it('leaves out what the form data already holds, and ticks only what fills an empty place', () => {
    expect(suggestionRows(card, fields)).toEqual([
      { field: fields[1], label: 'City', value: 'Valparaíso', now: 'Santiago', ticked: false },
      { field: fields[2], label: 'Email', value: 'robin@example.com', now: null, ticked: true },
      { field: fields[4], label: 'Site', value: 'https://robin.example', now: null, ticked: true },
      { field: fields[5], label: 'gallery', value: 'Sala Norte', now: 'Sala Sur', ticked: false },
      { field: fields[6], label: 'English level', value: 'B2', now: null, ticked: true },
    ]);
  });
});

describe('addSuggestions', () => {
  it('puts the ticked values in: a card value replaced, a link and an own field added or replaced', () => {
    const next = addSuggestions(card, [fields[1]!, fields[4]!, fields[5]!, fields[6]!]);
    expect(next).toMatchObject({ fullName: 'Robin Sample', city: 'Valparaíso' });
    expect(next.links).toEqual([...card.links, { label: 'Site', url: 'https://robin.example' }]);
    expect(next.custom).toEqual([
      { label: 'Gallery', value: 'Sala Norte' },
      { label: 'English level', value: 'B2' },
    ]);
  });

  it('brings back a removed field the user takes a value for', () => {
    const removed: FormCard = { ...card, hidden: ['email', 'phone'] };
    expect(addSuggestions(removed, [fields[2]!]).hidden).toEqual(['phone']);
  });

  it('keeps within 10 links and 30 own fields', () => {
    const full: FormCard = {
      ...card,
      links: Array.from({ length: 10 }, (_, i) => ({ label: `L${i}`, url: `https://example.com/${i}` })),
      custom: Array.from({ length: 30 }, (_, i) => ({ label: `F${i}`, value: 'x' })),
    };
    const next = addSuggestions(full, [fields[4]!, fields[6]!]);
    expect(next.links).toHaveLength(10);
    expect(next.custom).toHaveLength(30);
  });
});
