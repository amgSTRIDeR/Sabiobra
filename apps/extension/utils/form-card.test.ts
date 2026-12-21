import { describe, expect, it } from 'vitest';
import { type CardField, EMPTY_FORM_CARD, type FormCard } from '@sabiobra/contracts';
import { loadFormCard, saveFormCard } from './form-card';
import type { SettingsStorage } from './model-setting';

function memoryStorage(initial: Record<string, unknown> = {}): SettingsStorage & { data: Record<string, unknown> } {
  const data = { ...initial };
  return {
    data,
    get: async (keys) => Object.fromEntries((Array.isArray(keys) ? keys : [keys]).map((key) => [key, data[key]])),
    set: async (items) => {
      Object.assign(data, items);
    },
  };
}

/** Synthetic data: no real person (PROJECT.md §14.4). */
const fields: CardField[] = [
  { label: 'Name', value: 'Jordan Rivera' },
  { label: 'E-mail', value: 'jordan@example.com' },
  { label: 'Pronouns', value: 'they/them' },
];
const card: FormCard = {
  ...EMPTY_FORM_CARD,
  fullName: 'Jordan Rivera',
  email: 'jordan@example.com',
  custom: [{ label: 'Pronouns', value: 'they/them' }],
};

describe('form card storage', () => {
  it('round-trips the fields under their own key, with the values Autofill reads', async () => {
    const storage = memoryStorage();

    await saveFormCard(storage, fields);

    await expect(loadFormCard(storage)).resolves.toEqual({ status: 'loaded', fields, card });
    expect(Object.keys(storage.data)).toEqual(['user.formCard']);
    expect(storage.data['user.formCard']).toEqual({ version: 2, fields });
  });

  it('starts empty when nothing was saved', async () => {
    await expect(loadFormCard(memoryStorage())).resolves.toEqual({ status: 'loaded', fields: [], card: EMPTY_FORM_CARD });
  });

  // Snapshots of other profiles and backups hold it too: it is read as fields, and stored so on the next save.
  it('reads a card saved before as fields with the names it showed', async () => {
    const old = { ...EMPTY_FORM_CARD, fullName: 'Jordan Rivera', needsSponsorship: 'no' as const };
    const storage = memoryStorage({ 'user.formCard': { version: 1, card: old } });

    await expect(loadFormCard(storage)).resolves.toEqual({
      status: 'loaded',
      fields: [
        { label: 'Full name', value: 'Jordan Rivera' },
        { label: 'Needs visa sponsorship', value: 'no' },
      ],
      card: { ...old, custom: [] },
    });
  });

  // Fields had a type for a while before it went: it is dropped.
  it('reads fields saved with a type, without it', async () => {
    const storage = memoryStorage({
      'user.formCard': { version: 2, fields: [{ label: 'E-mail', value: 'jordan@example.com', type: 'email' }] },
    });
    const loaded = await loadFormCard(storage);
    expect(loaded.status === 'loaded' && loaded.fields).toEqual([{ label: 'E-mail', value: 'jordan@example.com' }]);
  });

  it.each([
    ['an unknown version', { version: 3, fields }],
    ['an invalid value', { version: 2, fields: [{ label: 'Site', value: 'http://example.com' }] }],
    ['an invalid card saved before', { version: 1, card: { ...EMPTY_FORM_CARD, email: 'not an email' } }],
  ])('reports %s as unreadable and leaves it untouched', async (_case, stored) => {
    const storage = memoryStorage({ 'user.formCard': stored });

    await expect(loadFormCard(storage)).resolves.toEqual({ status: 'unreadable' });
    expect(storage.data['user.formCard']).toEqual(stored);
  });

  it('refuses to save invalid fields and keeps the stored ones', async () => {
    const storage = memoryStorage();
    await saveFormCard(storage, fields);

    await expect(saveFormCard(storage, [{ label: 'Phone', value: '' }])).rejects.toThrow();
    await expect(loadFormCard(storage)).resolves.toEqual({ status: 'loaded', fields, card });
  });
});
