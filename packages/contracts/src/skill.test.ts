import { describe, expect, it } from 'vitest';
import {
  EMPTY_SKILLS,
  MAX_SKILL_INSTRUCTION_LENGTH,
  MAX_SKILLS,
  RECOMMENDED_RULES,
  SKILL_ICONS,
  skillIcon,
  skillSchema,
  skillsSchema,
} from './skill';

const skill = {
  id: '0b3f6a52-8d1e-4c7a-9f2e-3a6d5c4b2e10',
  name: 'CV and cover letter',
  capabilities: ['analyze', 'cv', 'cover-letter'],
  fileIds: ['6f1d2c1e-2b7a-4c1e-9d55-6a0b8f3e2c11', '9a7c3e1f-5b2d-4e8a-8c6f-1d0e2b4a6c83'],
  instruction: 'Lead with API work. Name the file Jordan_Rivera_CV_{role}.pdf.',
  stopWhenNotFit: true,
  templateId: 'cv-and-letter',
  letterTextId: null,
  readPage: true,
  rules: { keepFacts: true, onlySupported: true, keepLength: false },
  criteria: [],
};

const second = {
  ...skill,
  id: '1c4e7b63-9e2f-4d8b-a03f-4b7e6d5c3f21',
  name: 'Message to the recruiter',
  capabilities: ['text'],
  stopWhenNotFit: false,
  templateId: null,
};

describe('skillSchema', () => {
  it('accepts a skill, one without files or template, and trims the name', () => {
    expect(skillSchema.parse(skill)).toEqual(skill);
    const bare = { ...skill, name: '  Check fit ', capabilities: ['analyze'], fileIds: [], templateId: null };
    expect(skillSchema.parse(bare).name).toBe('Check fit');
  });

  // PROJECT.md §10.3: a skill saved before "Read the page" reads it when it writes a letter.
  it('reads a skill without "read the page" as reading it only when it writes a letter', () => {
    const { readPage: _readPage, ...saved } = skill;
    expect(skillSchema.parse(saved).readPage).toBe(true);
    expect(skillSchema.parse({ ...saved, capabilities: ['analyze', 'text'] }).readPage).toBe(false);
    expect(skillSchema.parse({ ...skill, capabilities: ['analyze', 'text'] }).readPage).toBe(true);
  });

  // ADR 0007: skills saved before the recommended rules existed keep them all on.
  it('reads a skill without rules as one with every recommended rule on', () => {
    const { rules: _rules, ...saved } = skill;
    expect(skillSchema.parse(saved).rules).toEqual({ keepFacts: true, onlySupported: true, keepLength: true });
    expect(RECOMMENDED_RULES).toEqual({ keepFacts: true, onlySupported: true, keepLength: true });
  });

  // Criteria moved from the profile into the skill (ADR 0011): skills saved before have none of their own.
  it('reads a skill without criteria as one with none, and keeps its own', () => {
    const { criteria: _criteria, ...saved } = skill;
    expect(skillSchema.parse(saved).criteria).toEqual([]);
    const criteria = [{ title: 'Remote', text: 'Fully remote', importance: 'dealbreaker' }];
    expect(skillSchema.parse({ ...skill, criteria }).criteria).toEqual(criteria);
  });

  it('drops a stored criterion with a rule when read', () => {
    const criteria = [
      { text: 'No mandatory relocation', importance: 'dealbreaker', rule: { noConditions: ['relocation'] } },
      { text: 'Fully remote', importance: 'important' },
    ];
    expect(skillSchema.parse({ ...skill, criteria }).criteria).toEqual([{ text: 'Fully remote', importance: 'important' }]);
  });

  it('rejects more than 20 criteria', () => {
    const criteria = Array.from({ length: 21 }, (_, i) => ({ text: `Criterion ${i}`, importance: 'important' }));
    expect(skillSchema.safeParse({ ...skill, criteria }).success).toBe(false);
  });

  // A skill saved before names its CV file as before: after the base file and the company.
  it('reads a skill without a CV file name as one without, and keeps one it has', () => {
    expect(skillSchema.parse(skill).cvFileName).toBeUndefined();
    const cvFileName = { template: 'Rivera_Jordan_CV_{title}', underscores: true };
    expect(skillSchema.parse({ ...skill, cvFileName }).cvFileName).toEqual(cvFileName);
  });

  it('reads a skill without the job title headline as one without', () => {
    expect(skillSchema.parse(skill).headlineFromJob).toBeUndefined();
    expect(skillSchema.parse({ ...skill, headlineFromJob: true }).headlineFromJob).toBe(true);
  });

  it('rejects a CV file name over 120 characters', () => {
    const cvFileName = { template: 'x'.repeat(121), underscores: false };
    expect(skillSchema.safeParse({ ...skill, cvFileName }).success).toBe(false);
  });

  it('reads a skill without a text sample letter as one without', () => {
    const { letterTextId: _letterTextId, ...saved } = skill;
    expect(skillSchema.parse(saved).letterTextId).toBeNull();
    const id = '2d5f8c74-af30-4e9c-b14a-5c8f7e6d4a32';
    expect(skillSchema.parse({ ...skill, letterTextId: id }).letterTextId).toBe(id);
  });

  it('keeps the icon the user chose, and reads a skill without one', () => {
    expect(skillSchema.parse({ ...skill, icon: 'rocket' }).icon).toBe('rocket');
    expect(skillSchema.parse(skill).icon).toBeUndefined();
  });

  it('keeps a recommended rule the user switched off', () => {
    expect(skillSchema.parse(skill).rules.keepLength).toBe(false);
  });

  it.each([
    ['no capabilities', { ...skill, capabilities: [] }],
    ['an unknown capability', { ...skill, capabilities: ['analyze', 'apply'] }],
    ['a repeated capability', { ...skill, capabilities: ['analyze', 'cv', 'cv'] }],
    // Analyse runs first, and the order on disk is the order of runs.
    ['capabilities out of order', { ...skill, capabilities: ['cv', 'analyze'] }],
    ['"stop when not a fit" without analyze', { ...skill, capabilities: ['cv'], stopWhenNotFit: true }],
    ['a blank name', { ...skill, name: '   ' }],
    ['a name over 60 characters', { ...skill, name: 'x'.repeat(61) }],
    ['an instruction over the limit', { ...skill, instruction: 'x'.repeat(MAX_SKILL_INSTRUCTION_LENGTH + 1) }],
    ['a file ID that is not a UUID', { ...skill, fileIds: ['../cv.pdf'] }],
    ['an unknown rule', { ...skill, rules: { ...skill.rules, keepTone: true } }],
    ['a rule that is not on or off', { ...skill, rules: { ...skill.rules, keepFacts: 'yes' } }],
    ['a repeated file ID', { ...skill, fileIds: [skill.fileIds[0], skill.fileIds[0]] }],
    ['more than 10 files', { ...skill, fileIds: Array.from({ length: 11 }, () => crypto.randomUUID()) }],
    ['a template ID that is not a slug', { ...skill, templateId: 'CV and letter' }],
    ['a text sample letter ID that is not a UUID', { ...skill, letterTextId: 'notes.txt' }],
    ['"read the page" that is not on or off', { ...skill, readPage: 'yes' }],
    ['an unknown icon', { ...skill, icon: 'skull' }],
    ['an extra field', { ...skill, model: 'claude-opus-5-5' }],
  ])('rejects %s', (_case, input) => {
    expect(skillSchema.safeParse(input).success).toBe(false);
  });
});

describe('skillsSchema', () => {
  it('accepts a list and the empty default', () => {
    const skills = { version: 1, skills: [skill, second] };

    expect(skillsSchema.parse(skills)).toEqual(skills);
    expect(skillsSchema.parse(EMPTY_SKILLS)).toEqual(EMPTY_SKILLS);
  });

  it.each([
    ['an unknown version', { version: 2, skills: [] }],
    ['repeated IDs', { version: 1, skills: [skill, { ...second, id: skill.id }] }],
    ['names that differ only in case', { version: 1, skills: [skill, { ...second, name: skill.name.toUpperCase() }] }],
    [
      `more than ${MAX_SKILLS} skills`,
      {
        version: 1,
        skills: Array.from({ length: MAX_SKILLS + 1 }, (_, i) => ({ ...skill, id: crypto.randomUUID(), name: `S${i}` })),
      },
    ],
  ])('rejects %s', (_case, input) => {
    expect(skillsSchema.safeParse(input).success).toBe(false);
  });
});

describe('skillIcon', () => {
  it('is the chosen icon', () => {
    expect(skillIcon({ icon: 'star', capabilities: ['analyze'] })).toBe('star');
  });

  // Until the user picks one, the icon follows the last step, so it changes with the steps.
  it.each([
    [['analyze'], 'target'],
    [['analyze', 'cv'], 'doc'],
    [['analyze', 'cv', 'cover-letter'], 'envelope'],
    [['cv', 'text'], 'bubble'],
  ] as const)('is %j → %s by default', (capabilities, icon) => {
    expect(skillIcon({ capabilities: [...capabilities] })).toBe(icon);
  });

  it('has twenty icons, each once', () => {
    expect(SKILL_ICONS).toHaveLength(20);
    expect(new Set(SKILL_ICONS).size).toBe(20);
  });
});
