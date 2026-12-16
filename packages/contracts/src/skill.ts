import { z } from './zod';

/** What the app can do (ADR 0004, decision 6), in the order a skill runs them. */
export const CAPABILITIES = ['analyze', 'cv', 'cover-letter', 'text'] as const;
export const capabilitySchema = z.enum(CAPABILITIES);

/** About 2,000 tokens: the instruction is sent with every request of the skill (ADR 0004, decision 11). */
export const MAX_SKILL_INSTRUCTION_LENGTH = 8_000;
export const MAX_SKILLS = 20;

const inRunOrder = (capabilities: readonly Capability[]) =>
  capabilities.every((capability, i) => i === 0 || CAPABILITIES.indexOf(capabilities[i - 1]!) < CAPABILITIES.indexOf(capability));

/**
 * A button the user configures (PROJECT.md §9.3). Whether its files exist and fit its capabilities
 * is checked against the library before a run, not here: a file can be deleted after the skill is saved.
 */
export const skillSchema = z
  .strictObject({
    id: z.uuid(),
    name: z.string().trim().min(1).max(60),
    capabilities: z.array(capabilitySchema).min(1).refine(inRunOrder, 'Capabilities repeat or are out of run order'),
    fileIds: z
      .array(z.uuid())
      .max(10)
      .refine((ids) => new Set(ids).size === ids.length, 'File IDs repeat'),
    instruction: z.string().max(MAX_SKILL_INSTRUCTION_LENGTH),
    stopWhenNotFit: z.boolean(),
    /** The shipped template the skill was copied from. */
    templateId: z
      .string()
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      .max(40)
      .nullable(),
  })
  .refine(
    (skill) => !skill.stopWhenNotFit || skill.capabilities.includes('analyze'),
    '"Stop when the job is not a fit" needs analyze',
  );

export const skillsSchema = z
  .strictObject({
    version: z.literal(1),
    skills: z.array(skillSchema).max(MAX_SKILLS),
  })
  .refine(({ skills }) => new Set(skills.map((skill) => skill.id)).size === skills.length, 'Skill IDs repeat')
  .refine(({ skills }) => new Set(skills.map((skill) => skill.name.toLowerCase())).size === skills.length, 'Skill names repeat');

export type Capability = z.infer<typeof capabilitySchema>;
export type Skill = z.infer<typeof skillSchema>;
export type Skills = z.infer<typeof skillsSchema>;

export const EMPTY_SKILLS: Skills = { version: 1, skills: [] };
