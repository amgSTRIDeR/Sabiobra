import type { CardField } from '@sabiobra/contracts';
import type { SuggestedField } from '@sabiobra/text-writer';
import { describe, expect, it } from 'vitest';
import { addSuggestions, suggestionRows } from './card-suggest';

/** Synthetic data: no real person (PROJECT.md §14.4). */
const kept: CardField[] = [
  { label: 'Name', value: 'Robin Sample' },
  { label: 'Town', value: 'Santiago' },
  { label: 'Instagram', value: 'https://www.instagram.com/robin.paints' },
  { label: 'Gallery', value: 'Sala Sur' },
];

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
  it('leaves out what the fields already hold, and ticks only what adds a field', () => {
    expect(suggestionRows(kept, fields)).toEqual([
      { field: fields[1], label: 'Town', value: 'Valparaíso', now: 'Santiago', ticked: false },
      { field: fields[2], label: 'Email', value: 'robin@example.com', now: null, ticked: true },
      { field: fields[4], label: 'Site', value: 'https://robin.example', now: null, ticked: true },
      { field: fields[5], label: 'Gallery', value: 'Sala Norte', now: 'Sala Sur', ticked: false },
      { field: fields[6], label: 'English level', value: 'B2', now: null, ticked: true },
    ]);
  });
});

describe('addSuggestions', () => {
  it('replaces the value of the field that means the same, under its name, and adds the others', () => {
    expect(addSuggestions(kept, [fields[1]!, fields[2]!, fields[4]!, fields[5]!, fields[6]!])).toEqual([
      { label: 'Name', value: 'Robin Sample' },
      { label: 'Town', value: 'Valparaíso' },
      { label: 'Instagram', value: 'https://www.instagram.com/robin.paints' },
      { label: 'Gallery', value: 'Sala Norte' },
      { label: 'Email', value: 'robin@example.com' },
      { label: 'Site', value: 'https://robin.example' },
      { label: 'English level', value: 'B2' },
    ]);
  });

  it('replaces the value of a field of the same name when no field means it, and is unticked', () => {
    const named: CardField[] = [{ label: 'Email', value: 'see my site' }];
    expect(suggestionRows(named, [fields[2]!])).toEqual([
      { field: fields[2], label: 'Email', value: 'robin@example.com', now: 'see my site', ticked: false },
    ]);
    expect(addSuggestions(named, [fields[2]!])).toEqual([{ label: 'Email', value: 'robin@example.com' }]);
  });

  it('keeps within 10 links and 40 fields', () => {
    const full: CardField[] = [
      ...Array.from({ length: 10 }, (_, i) => ({ label: `L${i}`, value: `https://example.com/${i}` })),
      ...Array.from({ length: 30 }, (_, i) => ({ label: `F${i}`, value: 'x' })),
    ];
    expect(addSuggestions(full, [fields[4]!, fields[6]!])).toEqual(full);
  });
});
