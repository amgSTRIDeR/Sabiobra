import { EMPTY_FORM_CARD } from '@sabiobra/contracts';
import { z } from '@sabiobra/contracts/zod';
import { LIBRARY_KEY, loadDocumentLibrary } from './document-library';
import { CARD_KEY, loadFormCard } from './form-card';
import { INSTRUCTION_KEY } from './form-instruction';
import { MODELS_KEY, type SettingsStorage } from './model-setting';
import { loadSkills, SKILLS_KEY } from './skills';
import { THEME_KEY } from './theme-setting';
import { CONTEXT_KEY, loadUserContext } from './user-context';

/**
 * A backup of everything the user saved but the API key (PROJECT.md §11): the stored records as they
 * are, each with its own version, so a backup restores what the loaders already know how to read.
 * The key never leaves the browser (ADR 0002), and the session's current job is not data to keep.
 */
export const BACKUP_FORMAT = 'sabiobra-backup';
const BACKUP_VERSION = 1;
/** Far above a full library; a larger file is not read at all. */
export const MAX_BACKUP_BYTES = 20 * 1024 * 1024;

const BACKUP_KEYS = [CONTEXT_KEY, CARD_KEY, INSTRUCTION_KEY, LIBRARY_KEY, SKILLS_KEY, MODELS_KEY, THEME_KEY] as const;

const backupSchema = z.strictObject({
  format: z.literal(BACKUP_FORMAT),
  version: z.literal(BACKUP_VERSION),
  exportedAt: z.iso.datetime(),
  // Unknown keys, the API key among them, make the file invalid: nothing else is ever written.
  data: z.strictObject(Object.fromEntries(BACKUP_KEYS.map((key) => [key, z.unknown().optional()]))),
});

export type Backup = z.infer<typeof backupSchema>;

/** What a backup holds, for the question before it replaces the saved data. */
export interface BackupSummary {
  facts: number;
  criteria: number;
  skills: number;
  files: number;
  formCard: boolean;
}

export type ReadBackup = { status: 'ok'; backup: Backup; summary: BackupSummary } | { status: 'refused'; message: string };

/** Storage that can also delete: a backup replaces the data, so what it does not hold goes. */
export interface BackupStorage extends SettingsStorage {
  remove(keys: string[]): Promise<void>;
}

export async function exportBackup(storage: SettingsStorage, now: Date): Promise<Backup> {
  const stored = await storage.get([...BACKUP_KEYS]);
  const data = Object.fromEntries(BACKUP_KEYS.filter((key) => stored[key] !== undefined).map((key) => [key, stored[key]]));
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: now.toISOString(), data };
}

/** `sabiobra-backup-YYYY-MM-DD.json`, by the local day. */
export function backupFileName(now: Date): string {
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
  return `sabiobra-backup-${day}.json`;
}

const NOT_A_BACKUP = 'This file is not a Sabiobra backup.';

/**
 * Reads a backup file, an untrusted input: the whole file is refused when any part of the user's own
 * data in it cannot be read, so that a restore never replaces readable data with unreadable data.
 * Settings (model, theme, instruction for forms) are kept as they are: their loaders drop a bad one.
 */
export async function readBackup(text: string): Promise<ReadBackup> {
  if (text.length > MAX_BACKUP_BYTES) return { status: 'refused', message: 'This file is too large to be a Sabiobra backup.' };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { status: 'refused', message: NOT_A_BACKUP };
  }
  const version = z.looseObject({ format: z.literal(BACKUP_FORMAT), version: z.number() }).safeParse(json);
  if (version.success && version.data.version > BACKUP_VERSION) {
    return { status: 'refused', message: 'This backup comes from a newer Sabiobra: update the extension first.' };
  }
  const parsed = backupSchema.safeParse(json);
  if (!parsed.success) return { status: 'refused', message: NOT_A_BACKUP };
  const checked = await checkStoredData(parsed.data.data);
  if (checked.unreadable.length > 0) {
    return {
      status: 'refused',
      message: `The ${checked.unreadable.join(', ')} in this backup cannot be read. Nothing was changed.`,
    };
  }
  return { status: 'ok', backup: parsed.data, summary: checked.summary };
}

/**
 * Reads stored records from a file with the app's own loaders, as if they were saved: the parts of
 * the user's data that cannot be read, and what the records hold.
 */
export async function checkStoredData(data: Record<string, unknown>): Promise<{ unreadable: string[]; summary: BackupSummary }> {
  const stored: SettingsStorage = {
    get: async (keys) => Object.fromEntries((Array.isArray(keys) ? keys : [keys]).map((key) => [key, data[key]])),
    set: async () => {
      throw new Error('A backup is only read here.');
    },
  };
  const [context, card, library, skills] = await Promise.all([
    loadUserContext(stored),
    loadFormCard(stored),
    loadDocumentLibrary(stored),
    loadSkills(stored),
  ]);
  const unreadable = [
    context.status === 'unreadable' && 'background and criteria',
    card.status === 'unreadable' && 'form card',
    library.status === 'unreadable' && 'library',
    skills.status === 'unreadable' && 'skills',
  ].filter((part) => part !== false);
  return {
    unreadable,
    summary: {
      facts: context.status === 'loaded' ? context.context.aboutMe.split('\n').filter((line) => line.trim() !== '').length : 0,
      // Before ADR 0011 the profile held them; since, each skill does.
      criteria:
        (context.status === 'loaded' ? context.context.criteria.length : 0) +
        (skills.status === 'loaded' ? skills.skills.skills.reduce((sum, skill) => sum + skill.criteria.length, 0) : 0),
      skills: skills.status === 'loaded' ? skills.skills.skills.length : 0,
      files: library.status === 'loaded' ? library.library.files.length : 0,
      formCard: card.status === 'loaded' && JSON.stringify(card.card) !== JSON.stringify(EMPTY_FORM_CARD),
    },
  };
}

/** Replaces the saved data with the backup's; the API key and the session stay as they are. */
export async function importBackup(storage: BackupStorage, backup: Backup): Promise<void> {
  const present = BACKUP_KEYS.filter((key) => backup.data[key] !== undefined);
  await storage.set(Object.fromEntries(present.map((key) => [key, backup.data[key]])));
  const absent = BACKUP_KEYS.filter((key) => backup.data[key] === undefined);
  if (absent.length > 0) await storage.remove(absent);
}
