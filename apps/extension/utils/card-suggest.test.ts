import type { CardField } from '@sabiobra/contracts';
import type { SuggestedField } from '@sabiobra/text-writer';
import { describe, expect, it } from 'vitest';
import { addSuggestions, suggestionRows } from './card-suggest';

/** Synthetic data: no real person (PROJECT.md §14.4). */
const kept: CardField[] = [
  { label: 'Name', value: 'Robin Sample', type: 'fullName' },
  { label: 'Town', value: 'Santiago', type: 'city' },
  { label: 'Instagram', value: 'https://www.instagram.com/robin.paints', type: 'link' },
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
  it('replaces the value of a field the user has, under its name, and adds the others with a type', () => {
    expect(addSuggestions(kept, [fields[1]!, fields[2]!, fields[4]!, fields[5]!, fields[6]!])).toEqual([
      { label: 'Name', value: 'Robin Sample', type: 'fullName' },
      { label: 'Town', value: 'Valparaíso', type: 'city' },
      { label: 'Instagram', value: 'https://www.instagram.com/robin.paints', type: 'link' },
      { label: 'Gallery', value: 'Sala Norte' },
      { label: 'Email', value: 'robin@example.com', type: 'email' },
      { label: 'Site', value: 'https://robin.example', type: 'link' },
      { label: 'English level', value: 'B2' },
    ]);
  });

  it('numbers a name another field has', () => {
    const named: CardField[] = [{ label: 'Email', value: 'see my site' }];
    expect(addSuggestions(named, [fields[2]!])).toEqual([
      { label: 'Email', value: 'see my site' },
      { label: 'Email 2', value: 'robin@example.com', type: 'email' },
    ]);
  });

  it('keeps within 10 links and 30 fields of the user own', () => {
    const full: CardField[] = [
      ...Array.from({ length: 10 }, (_, i) => ({ label: `L${i}`, value: `https://example.com/${i}`, type: 'link' as const })),
      ...Array.from({ length: 30 }, (_, i) => ({ label: `F${i}`, value: 'x' })),
    ];
    expect(addSuggestions(full, [fields[4]!, fields[6]!])).toEqual(full);
  });
});
