import { describe, expect, it } from 'vitest';
import type { SettingsStorage } from './model-setting';
import {
  createProfile,
  deleteProfile,
  ensureProfiles,
  loadProfiles,
  PROFILE_DATA_KEYS,
  PROFILES_KEY,
  ProfileEditError,
  renameProfile,
  switchProfile,
} from './profiles';

function memoryStorage(initial: Record<string, unknown> = {}) {
  const data: Record<string, unknown> = structuredClone(initial);
  const storage: SettingsStorage & { remove(keys: string[]): Promise<void> } = {
    get: async (keys) =>
      Object.fromEntries((Array.isArray(keys) ? keys : [keys]).filter((key) => key in data).map((key) => [key, data[key]])),
    set: async (items) => {
      Object.assign(data, structuredClone(items));
    },
    remove: async (keys) => {
      for (const key of keys) delete data[key];
    },
  };
  return { data, storage };
}

/** What a job search user has today: the profile's data and the settings shared by all profiles. */
const today = {
  'user.context': { version: 2, aboutMe: 'Backend engineer', criteria: [] },
  skills: { version: 1, skills: [] },
  'documents.library': { version: 3, files: [] },
  'settings.theme': 'day',
  'settings.providers': { anthropic: { apiKey: 'sk-ant-secret' } },
};

describe('ensureProfiles', () => {
  // ADR 0011: what the user has today becomes the profile "Job search", in place.
  it('makes the data of today the active profile "Job search" without moving it', async () => {
    const { data, storage } = memoryStorage(today);

    const index = await ensureProfiles(storage);

    expect(index.profiles.map((profile) => profile.name)).toEqual(['Job search']);
    expect(index.activeId).toBe(index.profiles[0]!.id);
    const { [PROFILES_KEY]: _index, ...rest } = data;
    expect(rest).toEqual(today);
  });

  it('keeps an index that exists', async () => {
    const { storage } = memoryStorage(today);
    const first = await ensureProfiles(storage);
    expect(await ensureProfiles(storage)).toEqual(first);
  });
});

describe('switchProfile', () => {
  it('keeps each profile its own data and leaves the shared settings alone', async () => {
    const { data, storage } = memoryStorage(today);
    const jobs = (await ensureProfiles(storage)).activeId;
    const dota = (await createProfile(storage, 'Dota 2 event team')).id;

    await switchProfile(storage, dota);
    // A new profile starts empty: none of the profile's data is there.
    for (const key of PROFILE_DATA_KEYS) expect(data[key]).toBeUndefined();
    expect(data['settings.theme']).toBe('day');
    expect(data['settings.providers']).toEqual(today['settings.providers']);

    await storage.set({ 'user.context': { version: 2, aboutMe: 'Support, 6k MMR', criteria: [] } });
    await switchProfile(storage, jobs);
    expect(data['user.context']).toEqual(today['user.context']);
    expect(data.skills).toEqual(today.skills);

    await switchProfile(storage, dota);
    expect(data['user.context']).toEqual({ version: 2, aboutMe: 'Support, 6k MMR', criteria: [] });
    expect((await loadProfiles(storage)).activeId).toBe(dota);
  });

  // ADR 0011: the last context belongs to the profile it was read in.
  it('keeps each profile its own last context', async () => {
    const { data, storage } = memoryStorage(today);
    const jobs = (await ensureProfiles(storage)).activeId;
    const dota = (await createProfile(storage, 'Dota')).id;
    const context = { version: 2, id: 'job-1', label: 'Senior Frontend Engineer' };
    await storage.set({ 'profile.lastContext': context });

    await switchProfile(storage, dota);
    expect(data['profile.lastContext']).toBeUndefined();
    await switchProfile(storage, jobs);
    expect(data['profile.lastContext']).toEqual(context);
  });

  // A switch cut short (the browser closed) is finished by the next one, never mixing two profiles.
  it('finishes a switch that was cut short after the index named the new profile', async () => {
    const { data, storage } = memoryStorage(today);
    const jobs = (await ensureProfiles(storage)).activeId;
    const dota = (await createProfile(storage, 'Dota')).id;
    await switchProfile(storage, dota);
    await storage.set({ 'user.context': { version: 2, aboutMe: 'Support', criteria: [] } });
    // As if the switch back stopped after saving Dota's data and marking where it goes.
    await storage.set({ [`profile.${dota}`]: { version: 1, data: { 'user.context': data['user.context'] } } });
    const index = await loadProfiles(storage);
    await storage.set({ [PROFILES_KEY]: { ...index, switchingTo: jobs } });

    await switchProfile(storage, jobs);

    expect(data['user.context']).toEqual(today['user.context']);
    await switchProfile(storage, dota);
    expect(data['user.context']).toEqual({ version: 2, aboutMe: 'Support', criteria: [] });
  });
});

describe('profile edits', () => {
  it('renames a profile, refusing a name another profile has', async () => {
    const { storage } = memoryStorage(today);
    const jobs = (await ensureProfiles(storage)).activeId;
    await createProfile(storage, 'Artist open calls');

    await renameProfile(storage, jobs, 'Jobs');
    expect((await loadProfiles(storage)).profiles.map((p) => p.name)).toEqual(['Jobs', 'Artist open calls']);
    await expect(renameProfile(storage, jobs, 'artist open calls')).rejects.toThrow(ProfileEditError);
    await expect(createProfile(storage, ' ')).rejects.toThrow(ProfileEditError);
  });

  it('deletes a profile with its data, but never the active one', async () => {
    const { data, storage } = memoryStorage(today);
    const jobs = (await ensureProfiles(storage)).activeId;
    const dota = (await createProfile(storage, 'Dota')).id;

    await expect(deleteProfile(storage, jobs)).rejects.toThrow(ProfileEditError);
    await deleteProfile(storage, dota);

    expect((await loadProfiles(storage)).profiles.map((p) => p.id)).toEqual([jobs]);
    expect(data[`profile.${dota}`]).toBeUndefined();
  });
});
