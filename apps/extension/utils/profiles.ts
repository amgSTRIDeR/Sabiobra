import { z } from '@sabiobra/contracts/zod';
import type { BackupStorage } from './backup';
import { CURRENT_JOB_KEY } from './current-job';
import { LIBRARY_KEY } from './document-library';
import { CARD_KEY } from './form-card';
import { INSTRUCTION_KEY } from './form-instruction';
import type { SettingsStorage } from './model-setting';
import { SETUP_KEY } from './profile-presets';
import { SKILLS_KEY } from './skills';
import { CONTEXT_KEY } from './user-context';

/**
 * Profiles (ADR 0011). The active profile's data stay under the keys every screen reads; the others
 * wait as snapshots under `profile.<id>`, and a switch swaps them. The model and key, the theme and
 * allowed sites are shared by all profiles and never move.
 */
export const PROFILES_KEY = 'profiles';
export const PROFILE_DATA_KEYS: string[] = [
  CONTEXT_KEY,
  CARD_KEY,
  INSTRUCTION_KEY,
  LIBRARY_KEY,
  SKILLS_KEY,
  SETUP_KEY,
  CURRENT_JOB_KEY,
];
export const MAX_PROFILES = 20;
const FIRST_PROFILE = 'Job search';

const profileSchema = z.strictObject({
  id: z.uuid(),
  name: z.string().trim().min(1).max(40),
});

const indexSchema = z
  .strictObject({
    version: z.literal(1),
    activeId: z.uuid(),
    profiles: z.array(profileSchema).min(1).max(MAX_PROFILES),
    /** A switch under way: set once the active profile is saved, cleared when the new one is in place. */
    switchingTo: z.uuid().optional(),
  })
  .refine(({ profiles, activeId }) => profiles.some((profile) => profile.id === activeId), 'No active profile');

const snapshotSchema = z.strictObject({ version: z.literal(1), data: z.record(z.string(), z.unknown()) });

export type Profile = z.infer<typeof profileSchema>;
export type ProfilesIndex = z.infer<typeof indexSchema>;

export class ProfileEditError extends Error {}

const snapshotKey = (id: string) => `profile.${id}`;

/** The index, or an error: profiles hold the user's own data and are never replaced silently. */
export async function loadProfiles(storage: SettingsStorage): Promise<ProfilesIndex> {
  const parsed = indexSchema.safeParse((await storage.get(PROFILES_KEY))[PROFILES_KEY]);
  if (!parsed.success) throw new Error('Your profiles could not be read. They were left unchanged.');
  return parsed.data;
}

/** The index, made on first use: the data saved so far become the active profile "Job search", in place. */
export async function ensureProfiles(storage: SettingsStorage): Promise<ProfilesIndex> {
  if ((await storage.get(PROFILES_KEY))[PROFILES_KEY] === undefined) {
    const id = crypto.randomUUID();
    const index: ProfilesIndex = { version: 1, activeId: id, profiles: [{ id, name: FIRST_PROFILE }] };
    await storage.set({ [PROFILES_KEY]: index });
    return index;
  }
  return loadProfiles(storage);
}

function checkedName(index: ProfilesIndex, name: string, except: string | null): string {
  const trimmed = name.trim();
  if (trimmed === '') throw new ProfileEditError('Give the profile a name.');
  if (trimmed.length > 40) throw new ProfileEditError('A profile name has at most 40 characters.');
  if (index.profiles.some((profile) => profile.id !== except && profile.name.toLowerCase() === trimmed.toLowerCase())) {
    throw new ProfileEditError(`There is already a profile "${trimmed}".`);
  }
  return trimmed;
}

/**
 * A new profile, not yet active, holding the given data (a copy or an imported file); empty without.
 * The snapshot is written before the index names the profile, so it is never listed without its data.
 */
export async function createProfile(storage: SettingsStorage, name: string, data: ProfileData = {}): Promise<Profile> {
  const index = await ensureProfiles(storage);
  if (index.profiles.length >= MAX_PROFILES) throw new ProfileEditError(`At most ${MAX_PROFILES} profiles.`);
  const profile = { id: crypto.randomUUID(), name: checkedName(index, name, null) };
  if (Object.keys(data).length > 0) await storage.set({ [snapshotKey(profile.id)]: { version: 1, data: profileOnly(data) } });
  await storage.set({ [PROFILES_KEY]: indexSchema.parse({ ...index, profiles: [...index.profiles, profile] }) });
  return profile;
}

/** The stored records of a profile, by key: live for the active one, its snapshot for the others. */
export type ProfileData = Record<string, unknown>;

const profileOnly = (data: ProfileData): ProfileData =>
  Object.fromEntries(PROFILE_DATA_KEYS.filter((key) => data[key] !== undefined).map((key) => [key, data[key]]));

export async function loadProfileData(storage: SettingsStorage, id: string): Promise<ProfileData> {
  const index = await loadProfiles(storage);
  if (!index.profiles.some((profile) => profile.id === id)) throw new Error(`No profile ${id}`);
  // During a switch cut short the live keys may be half replaced; the snapshots are whole.
  if (id === index.activeId && index.switchingTo === undefined) return profileOnly(await storage.get(PROFILE_DATA_KEYS));
  const stored = (await storage.get(snapshotKey(id)))[snapshotKey(id)];
  return stored === undefined ? {} : profileOnly(snapshotSchema.parse(stored).data);
}

/** The name, or the first of "name (2)", "name (3)"… no profile has, within the length limit. */
export function freeProfileName(index: ProfilesIndex, name: string): string {
  const base = name.trim().slice(0, 40) || 'Profile';
  const taken = new Set(index.profiles.map((profile) => profile.name.toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) {
    const suffix = ` (${n})`;
    const candidate = base.slice(0, 40 - suffix.length).trimEnd() + suffix;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

export async function renameProfile(storage: SettingsStorage, id: string, name: string): Promise<void> {
  const index = await loadProfiles(storage);
  const checked = checkedName(index, name, id);
  const profiles = index.profiles.map((profile) => (profile.id === id ? { ...profile, name: checked } : profile));
  await storage.set({ [PROFILES_KEY]: indexSchema.parse({ ...index, profiles }) });
}

/** Deletes a profile and its data; the active one cannot be: switch to another first. */
export async function deleteProfile(storage: BackupStorage, id: string): Promise<void> {
  const index = await loadProfiles(storage);
  if (id === index.activeId || index.switchingTo === id) throw new ProfileEditError('Switch to another profile first.');
  await storage.set({ [PROFILES_KEY]: { ...index, profiles: index.profiles.filter((profile) => profile.id !== id) } });
  await storage.remove([snapshotKey(id)]);
}

/**
 * Makes a profile active: saves the active one's data as its snapshot, then puts the other's in
 * place. Each step can be repeated, so a switch cut short is finished by the next call.
 */
export async function switchProfile(storage: BackupStorage, to: string): Promise<void> {
  let index = await loadProfiles(storage);
  if (index.switchingTo !== undefined) {
    await finishSwitch(storage, index, index.switchingTo);
    index = await loadProfiles(storage);
  }
  if (to === index.activeId) return;
  if (!index.profiles.some((profile) => profile.id === to)) throw new Error(`No profile ${to}`);

  const live = await storage.get(PROFILE_DATA_KEYS);
  const data = Object.fromEntries(PROFILE_DATA_KEYS.filter((key) => live[key] !== undefined).map((key) => [key, live[key]]));
  await storage.set({ [snapshotKey(index.activeId)]: { version: 1, data } });
  await storage.set({ [PROFILES_KEY]: { ...index, switchingTo: to } });
  await finishSwitch(storage, { ...index, switchingTo: to }, to);
}

async function finishSwitch(storage: BackupStorage, index: ProfilesIndex, to: string): Promise<void> {
  const stored = (await storage.get(snapshotKey(to)))[snapshotKey(to)];
  const snapshot = stored === undefined ? { version: 1 as const, data: {} } : snapshotSchema.parse(stored);
  const present = PROFILE_DATA_KEYS.filter((key) => snapshot.data[key] !== undefined);
  const absent = PROFILE_DATA_KEYS.filter((key) => snapshot.data[key] === undefined);
  await storage.set(Object.fromEntries(present.map((key) => [key, snapshot.data[key]])));
  if (absent.length > 0) await storage.remove(absent);
  const { switchingTo: _done, ...rest } = index;
  await storage.set({ [PROFILES_KEY]: { ...rest, activeId: to } });
  // Its data now live under the shared keys; the snapshot would only go stale.
  await storage.remove([snapshotKey(to)]);
}
