import { describe, expect, it } from 'vitest';
import {
  EMPTY_DOCUMENT_LIBRARY,
  EMPTY_SKILLS,
  skillSchema,
  type DocumentLibrary,
  type LibraryFile,
  type Skill,
} from '@sabiobra/contracts';
import type { SettingsStorage } from './model-setting';
import { SKILL_TEMPLATES } from './skill-templates';
import {
  addSkill,
  duplicateSkill,
  instructionCost,
  loadSkills,
  moveSkill,
  moveStoredSkill,
  removeSkill,
  removeStoredSkill,
  seedDefaultSkills,
  saveSkills,
  SkillEditError,
  skillProblems,
  skillSlots,
  toggleCapability,
  updateSkill,
} from './skills';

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

const template = (id: string) => {
  const found = SKILL_TEMPLATES.find((t) => t.id === id);
  if (!found) throw new Error(`No template ${id}`);
  return found;
};

const file = (kind: 'cv' | 'letter', fileName: string) => ({ id: crypto.randomUUID(), kind, fileName }) as unknown as LibraryFile;

describe('skill templates', () => {
  it('are valid skills with unique IDs and names', () => {
    expect(new Set(SKILL_TEMPLATES.map((t) => t.id)).size).toBe(SKILL_TEMPLATES.length);
    expect(new Set(SKILL_TEMPLATES.map((t) => t.name)).size).toBe(SKILL_TEMPLATES.length);
    for (const t of SKILL_TEMPLATES) {
      const skill = addSkill(EMPTY_SKILLS, t).skills[0];
      expect(skillSchema.safeParse(skill).success).toBe(true);
      expect(skill?.templateId).toBe(t.id);
    }
    expect(SKILL_TEMPLATES.map((t) => t.id)).toEqual(['check-fit', 'cv-for-job', 'cv-and-letter', 'recruiter-message']);
  });

  it('read the page when they write a letter, and not for a text only', () => {
    const added = (id: string) => addSkill(EMPTY_SKILLS, template(id)).skills[0]!;
    expect(added('cv-and-letter').readPage).toBe(true);
    expect(added('recruiter-message').readPage).toBe(false);
    expect(addSkill(EMPTY_SKILLS, null).skills[0]!.readPage).toBe(false);
  });
});

describe('skill edits', () => {
  it('adds a skill from a template with a new ID, and numbers a repeated name', () => {
    const once = addSkill(EMPTY_SKILLS, template('cv-for-job'));
    const twice = addSkill(once, template('cv-for-job'));

    expect(twice.skills.map((s) => s.name)).toEqual(['CV for this job', 'CV for this job (2)']);
    expect(twice.skills[0]?.id).not.toBe(twice.skills[1]?.id);
    expect(twice.skills[1]).toMatchObject({
      capabilities: ['analyze', 'cv'],
      fileIds: [],
      stopWhenNotFit: true,
      rules: { keepFacts: true, onlySupported: true, keepLength: true },
    });
  });

  it('adds a blank skill', () => {
    const skills = addSkill(EMPTY_SKILLS, null);

    expect(skills.skills[0]).toMatchObject({
      name: 'New skill',
      capabilities: ['analyze'],
      fileIds: [],
      instruction: '',
      stopWhenNotFit: true,
      templateId: null,
      letterTextId: null,
      readPage: false,
      rules: { keepFacts: true, onlySupported: true, keepLength: true },
    });
  });

  it('updates a skill, trimming the name', () => {
    const skills = addSkill(EMPTY_SKILLS, null);
    const id = skills.skills[0]!.id;

    expect(updateSkill(skills, id, { name: ' Data roles ', instruction: 'Short.' }).skills[0]).toMatchObject({
      name: 'Data roles',
      instruction: 'Short.',
    });
  });

  it.each<[string, Partial<Skill>, string]>([
    ['a blank name', { name: '  ' }, 'Enter a skill name.'],
    ['a taken name in another case', { name: 'check FIT' }, 'A skill named "check FIT" already exists.'],
    ['a long instruction', { instruction: 'x'.repeat(8_001) }, 'The instruction has at most 8000 characters.'],
    ['no capabilities', { capabilities: [] }, 'Choose at least one thing the skill does.'],
  ])('refuses %s with a message for the user', (_case, change, message) => {
    const skills = addSkill(addSkill(EMPTY_SKILLS, template('check-fit')), null);
    const id = skills.skills[1]!.id;

    expect(() => updateSkill(skills, id, change)).toThrow(new SkillEditError(message));
  });

  it(`refuses more skills than the limit`, () => {
    let skills = EMPTY_SKILLS;
    for (let i = 0; i < 20; i++) skills = addSkill(skills, null);

    expect(() => addSkill(skills, null)).toThrow(new SkillEditError('At most 20 skills.'));
  });

  it('removes a skill, and fails on an unknown ID', () => {
    const skills = addSkill(addSkill(EMPTY_SKILLS, template('check-fit')), template('cv-for-job'));

    expect(removeSkill(skills, skills.skills[0]!.id).skills.map((s) => s.name)).toEqual(['CV for this job']);
    expect(() => removeSkill(skills, crypto.randomUUID())).toThrow(/No skill/);
  });
});

describe('moveSkill', () => {
  const skills = ['check-fit', 'cv-for-job', 'cv-and-letter', 'recruiter-message'].reduce(
    (all, id) => addSkill(all, template(id)),
    EMPTY_SKILLS,
  );
  const names = (moved: typeof skills) => moved.skills.map((skill) => skill.name);

  it('puts a skill at the given place, the others keeping their order', () => {
    expect(names(moveSkill(skills, skills.skills[3]!.id, 0))).toEqual([
      'Message to the recruiter',
      'Check fit',
      'CV for this job',
      'CV and cover letter',
    ]);
    expect(names(moveSkill(skills, skills.skills[0]!.id, 2))).toEqual([
      'CV for this job',
      'CV and cover letter',
      'Check fit',
      'Message to the recruiter',
    ]);
  });

  it('keeps every skill exactly once for every move, and a move to its own place changes nothing', () => {
    for (const [from, skill] of skills.skills.entries()) {
      for (let to = 0; to < skills.skills.length; to += 1) {
        const moved = moveSkill(skills, skill.id, to);

        expect([...moved.skills].sort((a, b) => a.id.localeCompare(b.id))).toEqual(
          [...skills.skills].sort((a, b) => a.id.localeCompare(b.id)),
        );
        expect(moved.skills[to]).toBe(skill);
        if (to === from) expect(moved).toEqual(skills);
      }
    }
  });

  it('keeps a place past either end at that end and rejects an unknown skill', () => {
    expect(names(moveSkill(skills, skills.skills[1]!.id, -1))[0]).toBe('CV for this job');
    expect(names(moveSkill(skills, skills.skills[1]!.id, 99))[3]).toBe('CV for this job');
    expect(() => moveSkill(skills, crypto.randomUUID(), 0)).toThrow(/No skill/);
  });
});

describe('toggleCapability', () => {
  it('keeps the run order and turns "stop when not a fit" off without analyze', () => {
    const skill = addSkill(EMPTY_SKILLS, template('cv-for-job')).skills[0]!;

    expect(toggleCapability(skill, 'cover-letter')).toMatchObject({ capabilities: ['analyze', 'cv', 'cover-letter'] });
    expect(toggleCapability(skill, 'analyze')).toMatchObject({ capabilities: ['cv'], stopWhenNotFit: false });
    expect(toggleCapability({ ...skill, capabilities: ['cv'], stopWhenNotFit: false }, 'analyze')).toMatchObject({
      capabilities: ['analyze', 'cv'],
      stopWhenNotFit: true,
    });
  });
});

describe('skillProblems', () => {
  const cv = file('cv', 'CV.pdf');
  const letter = file('letter', 'Letter.pdf');
  const library: DocumentLibrary = { ...EMPTY_DOCUMENT_LIBRARY, files: [cv, letter] };
  const skill = (change: Partial<Skill>): Skill => ({
    ...addSkill(EMPTY_SKILLS, template('cv-and-letter')).skills[0]!,
    ...change,
  });

  it('finds none when each document capability has its file', () => {
    expect(skillProblems(skill({ fileIds: [cv.id, letter.id] }), library)).toEqual([]);
    expect(skillProblems(skill({ capabilities: ['analyze', 'text'], fileIds: [] }), library)).toEqual([]);
    expect(skillProblems(skill({ fileIds: [cv.id] }), library)).toEqual([]);
  });

  it('names a missing CV and a file deleted from the library; a sample letter is optional', () => {
    expect(skillProblems(skill({ fileIds: [crypto.randomUUID()] }), library)).toEqual([
      'A file of this skill was deleted from the library.',
      'Choose the document to tailor: the skill writes a CV.',
    ]);
  });

  it('names a text sample letter deleted from the library', () => {
    expect(skillProblems(skill({ fileIds: [cv.id], letterTextId: crypto.randomUUID() }), library)).toEqual([
      'The sample letter of this skill was deleted from the library.',
    ]);
  });
});

describe('skillSlots', () => {
  it('asks for the files of the capabilities a skill has, in run order', () => {
    expect(skillSlots(['analyze', 'cv', 'cover-letter']).map(({ kind, label }) => [kind, label])).toEqual([
      ['cv', 'Document to tailor'],
      ['letter', 'Sample letter'],
      ['text', 'Materials'],
    ]);
  });

  it('offers only materials, never required, when the skill writes no document', () => {
    expect(skillSlots(['analyze', 'text']).map(({ kind, missing }) => [kind, missing])).toEqual([['text', null]]);
  });
});

describe('instructionCost', () => {
  it('estimates the tokens of the instruction across the requests of a run, at the input price', () => {
    // 4,000 characters ≈ 1,000 tokens; analyze makes up to 4 requests and cv one: 5,000 tokens.
    expect(instructionCost('x'.repeat(4_000), ['analyze', 'cv'], 'claude-haiku-5-5')).toEqual({
      tokens: 1_000,
      requests: 5,
      usd: 0.0005,
    });
  });

  it('has no price for a model without a known one, and no cost without an instruction', () => {
    expect(instructionCost('x'.repeat(400), ['text'], 'claude-future')).toEqual({ tokens: 100, requests: 1, usd: null });
    expect(instructionCost('', ['analyze'], 'claude-haiku-5-5')).toEqual({ tokens: 0, requests: 4, usd: 0 });
  });
});

describe('duplicateSkill', () => {
  it('adds a copy right after the skill, under a free name and a new ID', () => {
    const skills = ['check-fit', 'cv-for-job'].reduce((all, id) => addSkill(all, template(id)), EMPTY_SKILLS);
    const original = { ...skills.skills[0]!, icon: 'star' as const, instruction: 'Be brief.' };
    const withIcon = { ...skills, skills: [original, skills.skills[1]!] };

    const copied = duplicateSkill(withIcon, original.id);

    expect(copied.skills.map((s) => s.name)).toEqual(['Check fit', 'Check fit (2)', 'CV for this job']);
    const copy = copied.skills[1]!;
    expect(copy.id).not.toBe(original.id);
    expect({ ...copy, id: original.id, name: original.name }).toEqual(original);
    expect(skillSchema.safeParse(copy).success).toBe(true);
  });

  it('refuses past the limit and rejects an unknown skill', () => {
    let skills = addSkill(EMPTY_SKILLS, template('check-fit'));
    while (skills.skills.length < 20) skills = addSkill(skills, null);
    expect(() => duplicateSkill(skills, skills.skills[0]!.id)).toThrow(SkillEditError);
    expect(() => duplicateSkill(EMPTY_SKILLS, crypto.randomUUID())).toThrow(/No skill/);
  });
});

describe('moveStoredSkill', () => {
  // Run reorders from what is saved, so a skill being edited on its screen is not saved with it.
  it('moves the saved skill and keeps the rest as saved', async () => {
    const skills = ['check-fit', 'cv-for-job', 'cv-and-letter'].reduce((all, id) => addSkill(all, template(id)), EMPTY_SKILLS);
    const storage = memoryStorage();
    await saveSkills(storage, skills);

    await moveStoredSkill(storage, skills.skills[2]!.id, 0);

    const loaded = await loadSkills(storage);
    expect(loaded.status === 'loaded' && loaded.skills.skills.map((s) => s.name)).toEqual([
      'CV and cover letter',
      'Check fit',
      'CV for this job',
    ]);
  });

  it('leaves unreadable skills untouched', async () => {
    const stored = { version: 7, skills: [] };
    const storage = memoryStorage({ skills: stored });
    await expect(moveStoredSkill(storage, crypto.randomUUID(), 0)).rejects.toThrow(/could not be read/);
    expect(storage.data.skills).toEqual(stored);
  });
});

describe('removeStoredSkill', () => {
  // Run deletes from what is saved, as it moves: nothing else of the saved skills changes.
  it('removes the saved skill and keeps the rest as saved', async () => {
    const skills = ['check-fit', 'cv-for-job', 'cv-and-letter'].reduce((all, id) => addSkill(all, template(id)), EMPTY_SKILLS);
    const storage = memoryStorage();
    await saveSkills(storage, skills);

    await removeStoredSkill(storage, skills.skills[1]!.id);

    const loaded = await loadSkills(storage);
    expect(loaded.status === 'loaded' && loaded.skills.skills).toEqual([skills.skills[0], skills.skills[2]]);
  });

  it('leaves unreadable skills untouched', async () => {
    const stored = { version: 7, skills: [] };
    const storage = memoryStorage({ skills: stored });
    await expect(removeStoredSkill(storage, crypto.randomUUID())).rejects.toThrow(/could not be read/);
    expect(storage.data.skills).toEqual(stored);
  });
});

describe('skills storage', () => {
  it('round-trips saved skills and starts empty', async () => {
    const storage = memoryStorage();
    await expect(loadSkills(storage)).resolves.toEqual({ status: 'loaded', skills: EMPTY_SKILLS });

    const skills = addSkill(EMPTY_SKILLS, template('check-fit'));
    await saveSkills(storage, skills);

    await expect(loadSkills(storage)).resolves.toEqual({ status: 'loaded', skills });
  });

  it('reports unreadable skills and leaves them untouched', async () => {
    const stored = { version: 7, skills: [] };
    const storage = memoryStorage({ skills: stored });

    await expect(loadSkills(storage)).resolves.toEqual({ status: 'unreadable' });
    expect(storage.data.skills).toEqual(stored);
  });
});

describe('seedDefaultSkills', () => {
  it('saves one skill per template when nothing was saved, once', async () => {
    const storage = memoryStorage();

    await seedDefaultSkills(storage);
    const loaded = await loadSkills(storage);
    if (loaded.status !== 'loaded') throw new Error('unreadable');
    expect(loaded.skills.skills.map((skill) => [skill.name, skill.templateId])).toEqual(
      SKILL_TEMPLATES.map((t) => [t.name, t.id]),
    );

    await seedDefaultSkills(storage);
    await expect(loadSkills(storage)).resolves.toEqual(loaded);
  });

  it('leaves saved skills alone, even an empty list or an unreadable one', async () => {
    for (const stored of [{ version: 1, skills: [] }, { version: 7 }]) {
      const storage = memoryStorage({ skills: stored });

      await seedDefaultSkills(storage);

      expect(storage.data.skills).toEqual(stored);
    }
  });
});
