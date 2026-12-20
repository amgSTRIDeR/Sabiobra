import { describe, expect, it } from 'vitest';
import { EMPTY_SKILLS, type UserContext } from '@sabiobra/contracts';
import type { SettingsStorage } from './model-setting';
import { SKILL_TEMPLATES } from './skill-templates';
import { copyCriteria, moveCriteria, moveStoredCriteria } from './skill-criteria';
import { addSkill, loadSkills, saveSkills } from './skills';
import { loadUserContext, saveUserContext } from './user-context';

function memoryStorage(initial: Record<string, unknown> = {}): SettingsStorage & { data: Record<string, unknown> } {
  const data: Record<string, unknown> = structuredClone(initial);
  return {
    data,
    get: async (keys) => Object.fromEntries((Array.isArray(keys) ? keys : [keys]).map((key) => [key, data[key]])),
    set: async (items) => {
      Object.assign(data, structuredClone(items));
    },
  };
}

const template = (id: string) => SKILL_TEMPLATES.find((t) => t.id === id)!;
// "Check fit" and "CV for this job" check fit; "Message to the recruiter" does too; a blank text skill does not.
const skills = (() => {
  const all = ['check-fit', 'cv-for-job'].reduce((list, id) => addSkill(list, template(id)), EMPTY_SKILLS);
  const text = addSkill(all, null);
  return {
    ...text,
    skills: text.skills.map((skill, i) =>
      i === 2 ? { ...skill, capabilities: ['text' as const], stopWhenNotFit: false } : skill,
    ),
  };
})();

const criteria: UserContext['criteria'] = [
  { title: 'Remote', text: 'Fully remote', importance: 'dealbreaker' },
  { text: 'Salary stated', importance: 'important' },
];
const context: UserContext = { version: 2, aboutMe: 'Backend engineer', criteria };

describe('moveCriteria', () => {
  // ADR 0011: the profile's criteria become the criteria of every skill that checks fit.
  it('copies the criteria into each skill with a fit check and empties the profile', () => {
    const moved = moveCriteria(context, skills);

    expect(moved?.context).toEqual({ ...context, criteria: [] });
    expect(moved?.skills.skills.map((skill) => skill.criteria)).toEqual([criteria, criteria, []]);
  });

  it('keeps criteria a skill already has', () => {
    const own = [{ text: 'Open call for painters', importance: 'dealbreaker' as const }];
    const withOwn = { ...skills, skills: skills.skills.map((skill, i) => (i === 0 ? { ...skill, criteria: own } : skill)) };

    expect(moveCriteria(context, withOwn)?.skills.skills.map((skill) => skill.criteria)).toEqual([own, criteria, []]);
  });

  it('does nothing when the profile has no criteria', () => {
    expect(moveCriteria({ ...context, criteria: [] }, skills)).toBeNull();
  });
});

describe('moveStoredCriteria', () => {
  it('moves stored criteria once', async () => {
    const storage = memoryStorage();
    await saveSkills(storage, skills);
    await saveUserContext(storage, context);

    await moveStoredCriteria(storage);
    const once = structuredClone(storage.data);
    await moveStoredCriteria(storage);

    expect(storage.data).toEqual(once);
    const loadedSkills = await loadSkills(storage);
    const loadedContext = await loadUserContext(storage);
    expect(loadedSkills.status === 'loaded' && loadedSkills.skills.skills[1]!.criteria).toEqual(criteria);
    expect(loadedContext.status === 'loaded' && loadedContext.context).toEqual({ ...context, criteria: [] });
  });

  // The user's own data: nothing moves when either side cannot be read.
  it('leaves everything as it is when the skills cannot be read', async () => {
    const storage = memoryStorage({ skills: { version: 9 } });
    await saveUserContext(storage, context);
    const before = structuredClone(storage.data);

    await moveStoredCriteria(storage);

    expect(storage.data).toEqual(before);
  });
});

describe('copyCriteria', () => {
  it('adds the criteria the skill lacks, by text, up to 20', () => {
    const own = [{ text: 'Fully remote', importance: 'important' as const }];

    expect(copyCriteria(own, criteria)).toEqual([own[0], criteria[1]]);
    const many = Array.from({ length: 19 }, (_, i) => ({ text: `C${i}`, importance: 'important' as const }));
    expect(copyCriteria(many, criteria)).toHaveLength(20);
  });
});
