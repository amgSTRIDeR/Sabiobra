import { describe, expect, it } from 'vitest';
import { EMPTY_USER_CONTEXT, type UserContext } from '@sabiobra/contracts';
import type { SettingsStorage } from './model-setting';
import { loadUserContext, saveUserContext } from './user-context';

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

const context: UserContext = {
  version: 1,
  aboutMe: 'Live in Uruguay',
  criteria: [{ text: 'Remote work from Uruguay is allowed', importance: 'dealbreaker' }],
  defaultRunInstruction: 'Point out security clearance requirements.',
};

describe('user context storage', () => {
  it('round-trips a saved context', async () => {
    const storage = memoryStorage();

    await saveUserContext(storage, context);

    await expect(loadUserContext(storage)).resolves.toEqual({ status: 'loaded', context });
  });

  it('starts empty when nothing was saved', async () => {
    await expect(loadUserContext(memoryStorage())).resolves.toEqual({ status: 'loaded', context: EMPTY_USER_CONTEXT });
  });

  it('reports unreadable saved data and leaves it untouched, so the user\'s text is never lost silently', async () => {
    const storage = memoryStorage({ 'user.context': { version: 99, aboutMe: 'my text' } });

    await expect(loadUserContext(storage)).resolves.toEqual({ status: 'unreadable' });
    expect(storage.data['user.context']).toEqual({ version: 99, aboutMe: 'my text' });
  });

  it('refuses to save an invalid context and keeps the stored one', async () => {
    const storage = memoryStorage();
    await saveUserContext(storage, context);

    await expect(saveUserContext(storage, { ...context, aboutMe: 'x'.repeat(4001) })).rejects.toThrow();
    await expect(loadUserContext(storage)).resolves.toEqual({ status: 'loaded', context });
  });
});
