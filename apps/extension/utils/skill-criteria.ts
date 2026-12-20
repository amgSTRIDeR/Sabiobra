import type { Skills, UserContext } from '@sabiobra/contracts';
import type { SettingsStorage } from './model-setting';
import { loadSkills, saveSkills } from './skills';
import { loadUserContext, saveUserContext } from './user-context';

type Criteria = UserContext['criteria'];

/** A skill holds at most this many criteria, as the profile did. */
const MAX_CRITERIA = 20;

/**
 * Moves the profile's criteria into the skills (ADR 0011): each skill with a fit check that has none
 * of its own gets a copy, and the profile keeps none. Null when the profile has no criteria to move.
 */
export function moveCriteria(context: UserContext, skills: Skills): { context: UserContext; skills: Skills } | null {
  if (context.criteria.length === 0) return null;
  return {
    context: { ...context, criteria: [] },
    skills: {
      ...skills,
      skills: skills.skills.map((skill) =>
        skill.capabilities.includes('analyze') && skill.criteria.length === 0 ? { ...skill, criteria: context.criteria } : skill,
      ),
    },
  };
}

/**
 * Moves stored criteria once: after an update, and after a backup made before the move is restored.
 * The skills are saved first, so an interruption leaves the criteria in both places, never in none.
 */
export async function moveStoredCriteria(storage: SettingsStorage): Promise<void> {
  const [context, skills] = await Promise.all([loadUserContext(storage), loadSkills(storage)]);
  if (context.status !== 'loaded' || skills.status !== 'loaded') return;
  const moved = moveCriteria(context.context, skills.skills);
  if (moved === null) return;
  await saveSkills(storage, moved.skills);
  await saveUserContext(storage, moved.context);
}

/** "Copy from a skill": the other skill's criteria this one lacks, by text, as many as fit. */
export function copyCriteria(own: Criteria, from: Criteria): Criteria {
  const texts = new Set(own.map((criterion) => criterion.text));
  return [...own, ...from.filter((criterion) => !texts.has(criterion.text))].slice(0, MAX_CRITERIA);
}
