import {
  CAPABILITIES,
  MAX_SKILL_INSTRUCTION_LENGTH,
  MAX_SKILLS,
  RECOMMENDED_RULES,
  skillsSchema,
  EMPTY_SKILLS,
  type Capability,
  type DocumentLibrary,
  type LibraryFile,
  type Skill,
  type Skills,
} from '@sabiobra/contracts';
import type { SettingsStorage } from './model-setting';
import { SKILL_TEMPLATES, type SkillTemplate } from './skill-templates';
import { claudePrice } from './usage';

export const SKILLS_KEY = 'skills';
const MAX_NAME = 60;

export type LoadedSkills = { status: 'loaded'; skills: Skills } | { status: 'unreadable' };

export async function loadSkills(storage: SettingsStorage): Promise<LoadedSkills> {
  const stored = (await storage.get(SKILLS_KEY))[SKILLS_KEY];
  if (stored === undefined) return { status: 'loaded', skills: EMPTY_SKILLS };
  const parsed = skillsSchema.safeParse(stored);
  // The user's own instructions: report it and leave it as it is.
  return parsed.success ? { status: 'loaded', skills: parsed.data } : { status: 'unreadable' };
}

export async function saveSkills(storage: SettingsStorage, skills: Skills): Promise<void> {
  await storage.set({ [SKILLS_KEY]: skillsSchema.parse(skills) });
}

/** A change the user asked for that skills do not allow; the message is shown as is. */
export class SkillEditError extends Error {}

/** Adds a copy of a template, or a blank skill for `null`. */
export function addSkill(skills: Skills, template: SkillTemplate | null): Skills {
  if (skills.skills.length >= MAX_SKILLS) throw new SkillEditError(`At most ${MAX_SKILLS} skills.`);
  const base = template ?? { id: null, name: 'New skill', capabilities: ['analyze'], instruction: '', stopWhenNotFit: true };
  const skill: Skill = {
    id: crypto.randomUUID(),
    name: freeName(skills, base.name),
    capabilities: [...base.capabilities],
    fileIds: [],
    instruction: base.instruction,
    stopWhenNotFit: base.stopWhenNotFit,
    templateId: base.id,
    letterTextId: null,
    readPage: (base.capabilities as readonly Capability[]).includes('cover-letter'),
    rules: { ...RECOMMENDED_RULES },
    criteria: [],
  };
  return { ...skills, skills: [...skills.skills, skill] };
}

/** Adds a copy of a skill right after it, under a free name. */
export function duplicateSkill(skills: Skills, id: string): Skills {
  const index = skills.skills.findIndex((skill) => skill.id === id);
  if (index < 0) throw new Error(`No skill ${id}`);
  if (skills.skills.length >= MAX_SKILLS) throw new SkillEditError(`At most ${MAX_SKILLS} skills.`);
  const original = skills.skills[index]!;
  const copy: Skill = { ...original, id: crypto.randomUUID(), name: freeName(skills, original.name) };
  return { ...skills, skills: [...skills.skills.slice(0, index + 1), copy, ...skills.skills.slice(index + 1)] };
}

export function updateSkill(skills: Skills, id: string, change: Partial<Omit<Skill, 'id'>>): Skills {
  const current = skills.skills.find((skill) => skill.id === id);
  if (!current) throw new Error(`No skill ${id}`);
  const next = { ...current, ...change, name: (change.name ?? current.name).trim() };
  if (next.name === '') throw new SkillEditError('Enter a skill name.');
  if (next.name.length > MAX_NAME) throw new SkillEditError(`A skill name has at most ${MAX_NAME} characters.`);
  if (skills.skills.some((skill) => skill.id !== id && skill.name.toLowerCase() === next.name.toLowerCase())) {
    throw new SkillEditError(`A skill named "${next.name}" already exists.`);
  }
  if (next.capabilities.length === 0) throw new SkillEditError('Choose at least one thing the skill does.');
  if (next.instruction.length > MAX_SKILL_INSTRUCTION_LENGTH) {
    throw new SkillEditError(`The instruction has at most ${MAX_SKILL_INSTRUCTION_LENGTH} characters.`);
  }
  return { ...skills, skills: skills.skills.map((skill) => (skill.id === id ? next : skill)) };
}

export function removeSkill(skills: Skills, id: string): Skills {
  if (!skills.skills.some((skill) => skill.id === id)) throw new Error(`No skill ${id}`);
  return { ...skills, skills: skills.skills.filter((skill) => skill.id !== id) };
}

/** Puts a skill at `index` in the list, the order of the side panel's buttons; a place past either end means that end. */
export function moveSkill(skills: Skills, id: string, index: number): Skills {
  const skill = skills.skills.find((candidate) => candidate.id === id);
  if (!skill) throw new Error(`No skill ${id}`);
  const others = skills.skills.filter((candidate) => candidate.id !== id);
  const place = Math.min(Math.max(index, 0), others.length);
  return { ...skills, skills: [...others.slice(0, place), skill, ...others.slice(place)] };
}

/**
 * Moves a skill as it is saved, for the run: a skill being edited on its screen keeps its unsaved changes
 * out of the save. Unreadable skills are left as they are.
 */
export async function moveStoredSkill(storage: SettingsStorage, id: string, index: number): Promise<void> {
  const loaded = await loadSkills(storage);
  if (loaded.status !== 'loaded') throw new Error('Your saved skills could not be read.');
  await saveSkills(storage, moveSkill(loaded.skills, id, index));
}

/** Deletes a skill as it is saved, for the run, as `moveStoredSkill` moves one. Unreadable skills are left as they are. */
export async function removeStoredSkill(storage: SettingsStorage, id: string): Promise<void> {
  const loaded = await loadSkills(storage);
  if (loaded.status !== 'loaded') throw new Error('Your saved skills could not be read.');
  await saveSkills(storage, removeSkill(loaded.skills, id));
}

/** Turns a capability on or off, keeping the run order; "stop when not a fit" follows analyze. */
export function toggleCapability(skill: Skill, capability: Capability): Skill {
  const on = skill.capabilities.includes(capability);
  const capabilities = CAPABILITIES.filter((c) => (c === capability ? !on : skill.capabilities.includes(c)));
  const stopWhenNotFit = capability === 'analyze' ? !on : skill.stopWhenNotFit;
  return { ...skill, capabilities, stopWhenNotFit };
}

/**
 * A place in a skill for files of one kind (ADR 0009): a capability that writes a document asks for
 * its base; materials are open to every skill.
 */
export interface SkillSlot {
  /** The capability that needs the files; null for materials, which any skill may use. */
  capability: Capability | null;
  /** How the files are read: as a document of sections and entries, or as a letter. */
  kind: LibraryFile['kind'];
  label: string;
  hint: string;
  /** Says what is missing and why, when the slot is empty; null when the files are optional. */
  missing: string | null;
}

const SLOTS: SkillSlot[] = [
  {
    capability: 'cv',
    kind: 'cv',
    label: 'Document to tailor',
    hint: 'Your CV as a PDF. With several, you choose one in the result.',
    missing: 'Choose the document to tailor: the skill writes a CV.',
  },
  {
    capability: 'cover-letter',
    kind: 'letter',
    label: 'Sample letter',
    hint: 'Optional. A PDF letter of yours keeps its design and voice; a text keeps the voice. Without one the letter follows a plain structure in a neutral design.',
    missing: null,
  },
  {
    capability: null,
    kind: 'text',
    label: 'Materials',
    hint: 'Optional. Text the skill sends to the model with your background, as more facts: projects, results, notes.',
    missing: null,
  },
];

/** The file places of a skill with these capabilities, in run order. */
export function skillSlots(capabilities: readonly Capability[]): SkillSlot[] {
  return SLOTS.filter((slot) => slot.capability === null || capabilities.includes(slot.capability));
}

/** What stops the skill from running with this library, for the user to fix; empty when it can run. */
export function skillProblems(skill: Skill, library: DocumentLibrary): string[] {
  const files = skill.fileIds.map((id) => library.files.find((file) => file.id === id));
  const kinds = new Set(files.flatMap((file) => (file ? [file.kind] : [])));
  const problems: string[] = [];
  if (files.includes(undefined)) problems.push('A file of this skill was deleted from the library.');
  const letterText = skill.capabilities.includes('cover-letter') ? skill.letterTextId : null;
  if (letterText !== null && !library.files.some((file) => file.id === letterText))
    problems.push('The sample letter of this skill was deleted from the library.');
  for (const slot of skillSlots(skill.capabilities))
    if (slot.missing !== null && !kinds.has(slot.kind)) problems.push(slot.missing);
  return problems;
}

/** Requests of one run that carry the skill instruction: analyze has up to four steps. */
const REQUESTS: Record<Capability, number> = { analyze: 4, cv: 1, 'cover-letter': 1, text: 1 };

/**
 * What the instruction adds to one run: about four characters a token, sent with each request,
 * at the uncached input price. Prompt caching makes repeated runs cheaper than this.
 */
export function instructionCost(
  instruction: string,
  capabilities: readonly Capability[],
  model: string,
): { tokens: number; requests: number; usd: number | null } {
  const tokens = Math.ceil(instruction.length / 4);
  const requests = capabilities.reduce((sum, capability) => sum + REQUESTS[capability], 0);
  const price = claudePrice(model);
  return { tokens, requests, usd: price === undefined ? null : (tokens * requests * price.input) / 1_000_000 };
}

function freeName(skills: Skills, name: string): string {
  const taken = new Set(skills.skills.map((skill) => skill.name.toLowerCase()));
  if (!taken.has(name.toLowerCase())) return name;
  for (let n = 2; ; n++) if (!taken.has(`${name} (${n})`.toLowerCase())) return `${name} (${n})`;
}

/** Saves the shipped templates as the user's first skills, unless skills were ever saved (ADR 0004, decision 7). */
export async function seedDefaultSkills(storage: SettingsStorage): Promise<void> {
  if ((await storage.get(SKILLS_KEY))[SKILLS_KEY] !== undefined) return;
  await saveSkills(
    storage,
    SKILL_TEMPLATES.reduce<Skills>((skills, template) => addSkill(skills, template), EMPTY_SKILLS),
  );
}
