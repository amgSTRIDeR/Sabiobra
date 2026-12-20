import { criterionSchema } from './user-context';
import { z } from './zod';

/** What the app can do (ADR 0004, decision 6), in the order a skill runs them. */
export const CAPABILITIES = ['analyze', 'cv', 'cover-letter', 'text'] as const;
export const capabilitySchema = z.enum(CAPABILITIES);

/** About 2,000 tokens: the instruction is sent with every request of the skill (ADR 0004, decision 11). */
export const MAX_SKILL_INSTRUCTION_LENGTH = 8_000;
export const MAX_SKILLS = 20;

/** The icons a skill may show on Run: one line set drawn for Sabiobra (docs/design/side-panel.md). */
export const SKILL_ICONS = [
  'target',
  'scale',
  'doc',
  'person',
  'envelope',
  'bubble',
  'pen',
  'question',
  'briefcase',
  'handshake',
  'checklist',
  'spark',
  'bolt',
  'globe',
  'compass',
  'rocket',
  'star',
  'flag',
  'bird',
  'code',
] as const;
export type SkillIcon = (typeof SKILL_ICONS)[number];

const DEFAULT_ICON: Record<Capability, SkillIcon> = {
  analyze: 'target',
  cv: 'doc',
  'cover-letter': 'envelope',
  text: 'bubble',
};

/** The icon the user chose; until then the icon of the skill's last step, so it follows the steps. */
export function skillIcon(skill: { icon?: SkillIcon | undefined; capabilities: readonly Capability[] }): SkillIcon {
  return skill.icon ?? DEFAULT_ICON[skill.capabilities[skill.capabilities.length - 1] ?? 'analyze'];
}

/**
 * Recommended rules of a skill (ADR 0007): on by default, each one the user may switch off.
 * Security rules are not here: they are locked in the prompts and in code.
 */
export const recommendedRulesSchema = z.strictObject({
  /** Employers, past job titles, dates, education, certificates and language levels stay as in the base CV. */
  keepFacts: z.boolean(),
  /** Nothing about the job seeker that the CV or About me does not support. */
  onlySupported: z.boolean(),
  /** A rewritten block is no longer than the one it replaces. */
  keepLength: z.boolean(),
});

export type RecommendedRules = z.infer<typeof recommendedRulesSchema>;

export const RECOMMENDED_RULES: RecommendedRules = { keepFacts: true, onlySupported: true, keepLength: true };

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
    /**
     * A text file of the library the skill takes as its sample letter when it has no PDF letter: its
     * voice and structure only (PROJECT.md §10.3). It is not a material. Skills saved before have none.
     */
    letterTextId: z.uuid().nullable().default(null),
    /**
     * The cover letter and texts get the page too, to draw on what it says about the company (PROJECT.md
     * §10.3); about 2–6k input tokens a request. Skills saved before read it when they write a letter.
     */
    readPage: z.boolean().optional(),
    /** Chosen by the user; without one the skill shows the icon of its last step (`skillIcon`). */
    icon: z.enum(SKILL_ICONS).optional(),
    /**
     * What a fit check of this skill checks the page against (ADR 0011: moved from the profile, so
     * each skill has its own). Skills saved before have none; the stored criteria are moved in once.
     */
    criteria: z.array(criterionSchema).max(20).default([]),
    /**
     * The name of the skill's tailored CVs, with {base}, {company} and {title}; built by code, never by
     * the model. Skills without one name them after the base file and the company.
     */
    cvFileName: z.strictObject({ template: z.string().trim().min(1).max(120), underscores: z.boolean() }).optional(),
    /**
     * The job title goes in as the CV's headline, set by code after the tailoring, whatever the model
     * wrote there. Off unless the user turns it on: a junior title may undersell a senior CV.
     */
    headlineFromJob: z.boolean().optional(),
    // Skills saved before ADR 0007 have no rules and keep them all on.
    rules: recommendedRulesSchema.default(RECOMMENDED_RULES),
  })
  .refine(
    (skill) => !skill.stopWhenNotFit || skill.capabilities.includes('analyze'),
    '"Stop when the job is not a fit" needs analyze',
  )
  .transform(({ readPage, ...skill }) => ({ ...skill, readPage: readPage ?? skill.capabilities.includes('cover-letter') }));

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
