import { z } from '@sabiobra/contracts/zod';
import { type BackupSummary, checkStoredData, MAX_BACKUP_BYTES } from './backup';
import { LIBRARY_KEY } from './document-library';
import { CURRENT_JOB_KEY } from './current-job';
import { CARD_KEY } from './form-card';
import { INSTRUCTION_KEY } from './form-instruction';
import type { SettingsStorage } from './model-setting';
import {
  createProfile,
  freeProfileName,
  loadProfileData,
  loadProfiles,
  type Profile,
  PROFILE_DATA_KEYS,
  type ProfileData,
} from './profiles';
import { loadSkills, SKILLS_KEY } from './skills';
import { CONTEXT_KEY } from './user-context';

/** The parts of a profile the user may tick when copying it (ADR 0011). */
export const PROFILE_PARTS = {
  background: { label: 'Background', keys: [CONTEXT_KEY] },
  skills: { label: 'Skills, with their criteria', keys: [SKILLS_KEY] },
  library: { label: 'Library files', keys: [LIBRARY_KEY] },
  forms: { label: 'Form details and instruction', keys: [CARD_KEY, INSTRUCTION_KEY] },
} as const;
export type ProfilePart = keyof typeof PROFILE_PARTS;

/**
 * A new profile with the ticked parts of another, under a name no profile has. The records are
 * copied as stored: profiles never share storage, so their IDs need not differ, and a skill's files
 * stay found when the library comes along.
 */
export async function copyProfile(
  storage: SettingsStorage,
  fromId: string,
  name: string,
  parts: readonly ProfilePart[],
): Promise<Profile> {
  const source = await loadProfileData(storage, fromId);
  const keys = new Set<string>(parts.flatMap((part) => PROFILE_PARTS[part].keys));
  return createProfile(storage, name, Object.fromEntries(Object.entries(source).filter(([key]) => keys.has(key))));
}

/** The names of the skills that start from library files: copied without the library, they lack them. */
export async function skillsUsingFiles(data: ProfileData): Promise<string[]> {
  const skills = await loadSkills(readOnly(data));
  if (skills.status !== 'loaded') return [];
  return skills.skills.skills
    .filter((skill) => skill.fileIds.length > 0 || skill.letterTextId !== null)
    .map((skill) => skill.name);
}

const readOnly = (data: ProfileData): SettingsStorage => ({
  get: async (keys) => Object.fromEntries((Array.isArray(keys) ? keys : [keys]).map((key) => [key, data[key]])),
  set: async () => {
    throw new Error('Only read here.');
  },
});

export const PROFILE_FORMAT = 'sabiobra-profile';
const PROFILE_VERSION = 1;

const profileFileSchema = z.strictObject({
  format: z.literal(PROFILE_FORMAT),
  version: z.literal(PROFILE_VERSION),
  exportedAt: z.iso.datetime(),
  name: z.string().trim().min(1).max(40),
  // Only the profile's own records: the key and shared settings make the file invalid.
  data: z.strictObject(Object.fromEntries(PROFILE_DATA_KEYS.map((key) => [key, z.unknown().optional()]))),
});
export type ProfileFile = z.infer<typeof profileFileSchema>;

/** One profile as a file, for another browser or to keep: its own records, never the key. */
export async function exportProfile(storage: SettingsStorage, id: string, now: Date): Promise<ProfileFile> {
  const index = await loadProfiles(storage);
  const profile = index.profiles.find((candidate) => candidate.id === id);
  if (profile === undefined) throw new Error(`No profile ${id}`);
  const data = withoutLastContext(await loadProfileData(storage, id));
  return { format: PROFILE_FORMAT, version: PROFILE_VERSION, exportedAt: now.toISOString(), name: profile.name, data };
}

/** `sabiobra-profile-<name>-YYYY-MM-DD.json`: the name in lower case, letters and digits only. */
export function profileFileName(name: string, now: Date): string {
  const slug =
    name
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '') || 'profile';
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
  return `sabiobra-profile-${slug}-${day}.json`;
}

export type ReadProfileFile =
  { status: 'ok'; profile: ProfileFile; summary: BackupSummary } | { status: 'refused'; message: string };

const NOT_A_PROFILE = 'This file is not a Sabiobra profile.';

/** Reads a profile file, an untrusted input: refused whole when any of its data cannot be read. */
export async function readProfileFile(text: string): Promise<ReadProfileFile> {
  if (text.length > MAX_BACKUP_BYTES) return { status: 'refused', message: 'This file is too large to be a Sabiobra profile.' };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { status: 'refused', message: NOT_A_PROFILE };
  }
  const version = z.looseObject({ format: z.literal(PROFILE_FORMAT), version: z.number() }).safeParse(json);
  if (version.success && version.data.version > PROFILE_VERSION) {
    return { status: 'refused', message: 'This profile comes from a newer Sabiobra: update the extension first.' };
  }
  const parsed = profileFileSchema.safeParse(json);
  if (!parsed.success) return { status: 'refused', message: NOT_A_PROFILE };
  const checked = await checkStoredData(parsed.data.data);
  if (checked.unreadable.length > 0) {
    return {
      status: 'refused',
      message: `The ${checked.unreadable.join(', ')} in this profile cannot be read. Nothing was added.`,
    };
  }
  return { status: 'ok', profile: parsed.data, summary: checked.summary };
}

/** Adds the file's profile as a new one, under its name or a free one; the active profile stays. */
export async function importProfile(storage: SettingsStorage, file: ProfileFile): Promise<Profile> {
  const index = await loadProfiles(storage);
  return createProfile(storage, freeProfileName(index, file.name), withoutLastContext(file.data));
}

/** The last context stays with the profile it was read in (ADR 0011): never exported or copied. */
function withoutLastContext(data: ProfileData): ProfileData {
  const { [CURRENT_JOB_KEY]: _left, ...rest } = data;
  return rest;
}
