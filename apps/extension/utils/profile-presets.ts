import { EMPTY_SKILLS, type DocumentLibrary, type FormCard, type Skills } from '@sabiobra/contracts';
import { SKILL_TEMPLATES } from './skill-templates';
import { addSkill, SKILLS_KEY } from './skills';

/**
 * Presets (ADR 0011): ready profiles without personal data, as data. Job search and General come
 * first; the others wait for the general engines (stage G).
 */
export const PROFILE_PRESETS = [
  {
    id: 'job-search',
    name: 'Job search',
    description: 'Check fit with a job, tailor your CV, write a cover letter and a message to the recruiter.',
  },
  { id: 'general', name: 'General', description: 'One free skill: ask anything about the open page, from your background.' },
] as const;
export type PresetId = (typeof PROFILE_PRESETS)[number]['id'];

/** Whether the profile's setup steps show in Profile; a profile without it never shows them. */
export const SETUP_KEY = 'profile.setupState';
export const SETUP_SHOWN = { version: 1, hidden: false } as const;
export const SETUP_HIDDEN = { version: 1, hidden: true } as const;

const GENERAL_SKILL = {
  name: 'Ask about this page',
  capabilities: ['text' as const],
  instruction:
    'Answer what I ask about the page, using my background where it helps. Be short and concrete. If the page does not say something, say so.',
  stopWhenNotFit: false,
  // A free skill reads the page it is asked about.
  readPage: true,
};

function presetSkills(id: PresetId): Skills {
  if (id === 'job-search') return SKILL_TEMPLATES.reduce<Skills>((skills, template) => addSkill(skills, template), EMPTY_SKILLS);
  // A blank skill made into the free one, so it gets an ID and every field a new skill has.
  const added = addSkill(EMPTY_SKILLS, null);
  return { ...added, skills: added.skills.map((skill) => ({ ...skill, ...GENERAL_SKILL })) };
}

/** A new profile's data from a preset: its skills, and the setup steps to go through. */
export function presetData(id: PresetId): Record<string, unknown> {
  return { [SKILLS_KEY]: presetSkills(id), [SETUP_KEY]: SETUP_SHOWN };
}

export type SetupStepId = 'background' | 'links' | 'form' | 'library' | 'skills';

/** The setup steps in order, each done by what the profile holds; any can be left for later. */
export function setupSteps(profile: {
  aboutMe: string;
  card: FormCard;
  library: DocumentLibrary;
  skills: number;
}): { id: SetupStepId; done: boolean }[] {
  const { links, ...rest } = profile.card;
  const formFilled = Object.values(rest).some((value) => value !== '' && value !== null);
  return [
    { id: 'background', done: profile.aboutMe.trim() !== '' },
    { id: 'links', done: links.length > 0 },
    { id: 'form', done: formFilled },
    { id: 'library', done: profile.library.files.length > 0 },
    { id: 'skills', done: profile.skills > 0 },
  ];
}
