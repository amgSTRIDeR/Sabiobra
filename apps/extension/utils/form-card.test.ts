import { describe, expect, it } from 'vitest';
import { EMPTY_FORM_CARD, type FormCard } from '@sabiobra/contracts';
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

const card: FormCard = { ...EMPTY_FORM_CARD, fullName: 'Jordan Rivera', email: 'jordan@example.com', needsSponsorship: 'no' };

describe('form card storage', () => {
  it('round-trips a saved card under its own key, apart from the context sent to analysis', async () => {
    const storage = memoryStorage();

    await saveFormCard(storage, card);

    await expect(loadFormCard(storage)).resolves.toEqual({ status: 'loaded', card });
    expect(Object.keys(storage.data)).toEqual(['user.formCard']);
    expect(storage.data['user.formCard']).toEqual({ version: 1, card });
  });

  it('starts empty when nothing was saved', async () => {
    await expect(loadFormCard(memoryStorage())).resolves.toEqual({ status: 'loaded', card: EMPTY_FORM_CARD });
  });

  it.each([
    ['an unknown version', { version: 2, card }],
    ['an invalid value', { version: 1, card: { ...card, email: 'not an email' } }],
  ])('reports %s as unreadable and leaves it untouched', async (_case, stored) => {
    const storage = memoryStorage({ 'user.formCard': stored });

    await expect(loadFormCard(storage)).resolves.toEqual({ status: 'unreadable' });
    expect(storage.data['user.formCard']).toEqual(stored);
  });

  it('refuses to save an invalid card and keeps the stored one', async () => {
    const storage = memoryStorage();
    await saveFormCard(storage, card);

    await expect(saveFormCard(storage, { ...card, phone: 'call me' })).rejects.toThrow();
    await expect(loadFormCard(storage)).resolves.toEqual({ status: 'loaded', card });
  });
});
