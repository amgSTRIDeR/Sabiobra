import { z } from '@sabiobra/contracts/zod';
import { EMPTY_SKILLS, type DocumentLibrary, type CardField, type Skills } from '@sabiobra/contracts';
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

// Documents come before Autofill data, so its Suggest button reads them too.
export const SETUP_STEP_IDS = ['background', 'library', 'form', 'skills'] as const;
export type SetupStepId = (typeof SETUP_STEP_IDS)[number];

/** The setup steps in order, each done by what the profile holds; any can be left for later. */
export function setupSteps(profile: {
  aboutMe: string;
  fields: readonly CardField[];
  library: DocumentLibrary;
  skills: number;
}): { id: SetupStepId; done: boolean }[] {
  return [
    { id: 'background', done: profile.aboutMe.trim() !== '' },
    { id: 'library', done: profile.library.files.length > 0 },
    { id: 'form', done: profile.fields.length > 0 },
    { id: 'skills', done: profile.skills > 0 },
  ];
}

const setupSchema = z.object({
  version: z.literal(1),
  hidden: z.boolean(),
  /** Closed with "Fill in later": Profile shows a line to come back. */
  paused: z.boolean().optional(),
  /** The step the wizard was on, so it opens there again. */
  // Links were a step of their own before they joined the autofill fields.
  step: z
    .enum([...SETUP_STEP_IDS, 'links'])
    .transform((step) => (step === 'links' ? 'form' : step))
    .optional(),
});

/** The wizard, the line it left when paused, or nothing (no setup, hidden for good, unreadable). */
export type SetupState = { mode: 'wizard' | 'paused'; step: SetupStepId | null } | { mode: 'off' };

export function readSetup(value: unknown): SetupState {
  const parsed = setupSchema.safeParse(value);
  if (!parsed.success || parsed.data.hidden) return { mode: 'off' };
  return { mode: parsed.data.paused === true ? 'paused' : 'wizard', step: parsed.data.step ?? null };
}

/** The stored value of a wizard open or paused at a step. */
export function setupAt(mode: 'wizard' | 'paused', step: SetupStepId) {
  return { version: 1, hidden: false, paused: mode === 'paused', step } as const;
}

/** Where the wizard opens: the step the user left, or the first one not done yet. */
export function startStep(step: SetupStepId | null, steps: { id: SetupStepId; done: boolean }[]): SetupStepId {
  return step ?? steps.find((each) => !each.done)?.id ?? SETUP_STEP_IDS[SETUP_STEP_IDS.length - 1]!;
}

export function nextStep(step: SetupStepId): SetupStepId | null {
  return SETUP_STEP_IDS[SETUP_STEP_IDS.indexOf(step) + 1] ?? null;
}

export function previousStep(step: SetupStepId): SetupStepId | null {
  return SETUP_STEP_IDS[SETUP_STEP_IDS.indexOf(step) - 1] ?? null;
}
