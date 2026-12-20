import { describe, expect, it } from 'vitest';
import { EMPTY_SKILLS } from '@sabiobra/contracts';
import type { SettingsStorage } from './model-setting';
import {
  copyProfile,
  exportProfile,
  importProfile,
  PROFILE_FORMAT,
  profileFileName,
  readProfileFile,
  skillsUsingFiles,
} from './profile-copy';
import { createProfile, ensureProfiles, loadProfiles, switchProfile } from './profiles';
import { SKILL_TEMPLATES } from './skill-templates';
import { addSkill } from './skills';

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

const fileId = '6f1d2c1e-2b7a-4c1e-9d55-6a0b8f3e2c11';
const skills = (() => {
  const added = SKILL_TEMPLATES.slice(0, 2).reduce((all, template) => addSkill(all, template), EMPTY_SKILLS);
  return { ...added, skills: added.skills.map((skill, i) => (i === 0 ? { ...skill, fileIds: [fileId] } : skill)) };
})();

/** A job search profile with every part filled in. */
const jobs = {
  'user.context': { version: 2, aboutMe: 'Backend engineer\nLives in Lisbon', criteria: [] },
  skills,
  'documents.library': { version: 3, files: [] },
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
  'user.formInstruction': { version: 1, text: 'Answer briefly.' },
  // ADR 0011: the last context is never copied, nor exported.
  'profile.lastContext': { version: 2, id: 'job-1', label: 'Senior Frontend Engineer' },
  'settings.theme': 'day',
  'settings.providers': { anthropic: { apiKey: 'sk-ant-secret' } },
};

async function setUp() {
  const memory = memoryStorage(jobs);
  const index = await ensureProfiles(memory.storage);
  return { ...memory, jobsId: index.activeId };
}

describe('copyProfile', () => {
  // ADR 0011: a new profile from another, with the parts the user ticks.
  it('copies the ticked parts of the active profile into a new one, leaving the source as it was', async () => {
    const { data, storage, jobsId } = await setUp();

    const copy = await copyProfile(storage, jobsId, 'Freelance', ['background', 'skills']);
    await switchProfile(storage, copy.id);

    expect(data['user.context']).toEqual(jobs['user.context']);
    expect(data.skills).toEqual(jobs.skills);
    expect(data['documents.library']).toBeUndefined();
    expect(data['user.formCard']).toBeUndefined();
    expect(data['user.formInstruction']).toBeUndefined();

    // Later edits never reach the source.
    await storage.set({ 'user.context': { version: 2, aboutMe: 'Freelancer', criteria: [] } });
    await switchProfile(storage, jobsId);
    expect(data['user.context']).toEqual(jobs['user.context']);
  });

  it('copies from a profile that is not active, form details included', async () => {
    const { data, storage, jobsId } = await setUp();
    const other = await createProfile(storage, 'Empty');
    await switchProfile(storage, other.id);

    const copy = await copyProfile(storage, jobsId, 'Grants', ['forms', 'library']);
    await switchProfile(storage, copy.id);

    expect(data['user.formCard']).toEqual(jobs['user.formCard']);
    expect(data['user.formInstruction']).toEqual(jobs['user.formInstruction']);
    expect(data['documents.library']).toEqual(jobs['documents.library']);
    expect(data.skills).toBeUndefined();
    expect((await loadProfiles(storage)).profiles.map((p) => p.name)).toEqual(['Job search', 'Empty', 'Grants']);
  });
});

describe('skillsUsingFiles', () => {
  it('names the skills that start from library files', async () => {
    expect(await skillsUsingFiles(jobs)).toEqual([skills.skills[0]!.name]);
    expect(await skillsUsingFiles({})).toEqual([]);
  });
});

describe('profile file', () => {
  it('exports a profile without the key or shared settings, and imports it as a new profile', async () => {
    const { data, storage, jobsId } = await setUp();
    const now = new Date(2026, 11, 20, 9, 30);

    const file = await exportProfile(storage, jobsId, now);
    expect(file.format).toBe(PROFILE_FORMAT);
    expect(file.name).toBe('Job search');
    expect(JSON.stringify(file)).not.toContain('sk-ant-secret');
    expect(Object.keys(file.data).sort()).toEqual(
      ['documents.library', 'skills', 'user.context', 'user.formCard', 'user.formInstruction'].sort(),
    );
    expect(profileFileName('Job search', now)).toBe('sabiobra-profile-job-search-2026-12-20.json');

    const read = await readProfileFile(JSON.stringify(file));
    if (read.status !== 'ok') throw new Error(read.message);
    expect(read.summary).toMatchObject({ facts: 2, skills: 2, files: 0, formCard: true });

    // The name is taken, so the import gets a free one.
    const imported = await importProfile(storage, read.profile);
    expect(imported.name).toBe('Job search (2)');
    await switchProfile(storage, imported.id);
    expect(data.skills).toEqual(jobs.skills);
    expect(data['settings.providers']).toEqual(jobs['settings.providers']);
  });

  it.each([
    ['not JSON', 'nope'],
    [
      'a backup, not a profile',
      JSON.stringify({ format: 'sabiobra-backup', version: 1, exportedAt: new Date().toISOString(), data: {} }),
    ],
    [
      'a key in it',
      JSON.stringify({
        format: PROFILE_FORMAT,
        version: 1,
        exportedAt: new Date().toISOString(),
        name: 'X',
        data: { 'settings.providers': { anthropic: { apiKey: 'sk' } } },
      }),
    ],
    [
      'unreadable skills',
      JSON.stringify({
        format: PROFILE_FORMAT,
        version: 1,
        exportedAt: new Date().toISOString(),
        name: 'X',
        data: { skills: { version: 9 } },
      }),
    ],
  ])('refuses a file with %s', async (_case, text) => {
    expect((await readProfileFile(text)).status).toBe('refused');
  });

  it('refuses a profile from a newer version', async () => {
    const text = JSON.stringify({
      format: PROFILE_FORMAT,
      version: 2,
      exportedAt: new Date().toISOString(),
      name: 'X',
      data: {},
    });
    const read = await readProfileFile(text);
    expect(read.status === 'refused' && read.message).toMatch(/newer/);
  });
});
