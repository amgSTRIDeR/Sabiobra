import { describe, expect, it } from 'vitest';
import { EMPTY_SKILLS } from '@sabiobra/contracts';
import { BACKUP_FORMAT, backupFileName, exportBackup, importBackup, MAX_BACKUP_BYTES, readBackup } from './backup';
import type { SettingsStorage } from './model-setting';
import { PROVIDERS_KEY } from './provider-setting';
import { SKILL_TEMPLATES } from './skill-templates';
import { addSkill, saveSkills } from './skills';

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

const skills = SKILL_TEMPLATES.slice(0, 2).reduce((all, template) => addSkill(all, template), EMPTY_SKILLS);

/** Everything a user may have saved, as the app stores it. */
async function fullStorage() {
  const memory = memoryStorage({
    'user.context': {
      version: 2,
      aboutMe: 'Backend engineer, 8 years\nLives in Lisbon',
      criteria: [{ text: 'Fully remote', importance: 'dealbreaker' }],
    },
    'user.formCard': {
      version: 1,
      card: {
        fullName: 'Alex Doe',
        email: 'alex@example.com',
        phone: '',
        links: [],
        city: '',
        country: '',
        workAuthorization: '',
        needsSponsorship: null,
        willingToRelocate: null,
        noticePeriod: '',
        availableFrom: null,
        salaryExpectation: '',
      },
    },
    'user.formInstruction': { version: 1, text: 'Short answers.' },
    'documents.library': { version: 3, files: [] },
    'settings.theme': 'day',
    [PROVIDERS_KEY]: { anthropic: { apiKey: 'sk-ant-secret' } },
    'session.currentJob': { id: 'x' },
  });
  await saveSkills(memory.storage, skills);
  return memory;
}

describe('exportBackup', () => {
  // The key never leaves the browser (ADR 0002); a backup holds only the user's data and choices.
  it('holds everything but the API key, as stored', async () => {
    const { data, storage } = await fullStorage();

    const backup = await exportBackup(storage, new Date('2026-12-20T10:00:00Z'));

    expect(backup.format).toBe(BACKUP_FORMAT);
    expect(backup.exportedAt).toBe('2026-12-20T10:00:00.000Z');
    expect(backup.data).toEqual({
      'user.context': data['user.context'],
      'user.formCard': data['user.formCard'],
      'user.formInstruction': data['user.formInstruction'],
      'documents.library': data['documents.library'],
      skills: data.skills,
      'settings.theme': 'day',
    });
    expect(JSON.stringify(backup)).not.toContain('sk-ant-secret');
  });

  it('names the file by the day', () => {
    expect(backupFileName(new Date(2026, 11, 20, 23, 30))).toBe('sabiobra-backup-2026-12-20.json');
  });
});

describe('readBackup and importBackup', () => {
  it('restores an export into another browser, keeping that browser key', async () => {
    const source = await fullStorage();
    const text = JSON.stringify(await exportBackup(source.storage, new Date()));
    const target = memoryStorage({ [PROVIDERS_KEY]: { anthropic: { apiKey: 'sk-ant-other' } }, 'settings.theme': 'graphite' });

    const read = await readBackup(text);
    if (read.status !== 'ok') throw new Error(read.message);
    await importBackup(target.storage, read.backup);

    const { [PROVIDERS_KEY]: sourceKey, 'session.currentJob': _job, ...restored } = source.data;
    expect(sourceKey).toBeDefined();
    expect(target.data).toEqual({ ...restored, [PROVIDERS_KEY]: { anthropic: { apiKey: 'sk-ant-other' } } });
  });

  // A backup replaces the data: what it does not hold was empty when it was made.
  it('removes saved data the backup does not hold, but never the key', async () => {
    const empty = memoryStorage();
    const text = JSON.stringify(await exportBackup(empty.storage, new Date()));
    const target = await fullStorage();

    const read = await readBackup(text);
    if (read.status !== 'ok') throw new Error(read.message);
    await importBackup(target.storage, read.backup);

    expect(Object.keys(target.data).sort()).toEqual(['session.currentJob', PROVIDERS_KEY]);
  });

  it('says what a backup replaces', async () => {
    const { storage } = await fullStorage();
    const read = await readBackup(JSON.stringify(await exportBackup(storage, new Date())));

    expect(read.status === 'ok' && read.summary).toEqual({ facts: 2, criteria: 1, skills: 2, files: 0, formCard: true });
  });

  it.each([
    ['not JSON', '{', /not a Sabiobra backup/],
    ['another file', JSON.stringify({ hello: 1 }), /not a Sabiobra backup/],
    [
      'a newer format',
      JSON.stringify({ format: BACKUP_FORMAT, version: 2, exportedAt: '2026-12-20T10:00:00.000Z', data: {} }),
      /newer/,
    ],
    [
      'an API key',
      JSON.stringify({
        format: BACKUP_FORMAT,
        version: 1,
        exportedAt: '2026-12-20T10:00:00.000Z',
        data: { [PROVIDERS_KEY]: {} },
      }),
      /not a Sabiobra backup/,
    ],
    [
      'unreadable skills',
      JSON.stringify({
        format: BACKUP_FORMAT,
        version: 1,
        exportedAt: '2026-12-20T10:00:00.000Z',
        data: { skills: { version: 9 } },
      }),
      /skills/i,
    ],
  ])('refuses %s', async (_name, text, message) => {
    const read = await readBackup(text);
    expect(read.status).toBe('refused');
    expect(read.status === 'refused' && read.message).toMatch(message);
  });

  it('refuses a file over the size limit before reading it', async () => {
    const read = await readBackup('x'.repeat(MAX_BACKUP_BYTES + 1));
    expect(read.status === 'refused' && read.message).toMatch(/too large/);
  });
});
