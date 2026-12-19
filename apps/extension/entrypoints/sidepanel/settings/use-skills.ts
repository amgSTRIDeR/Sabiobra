import { useCallback } from 'react';
import type { Skills } from '@sabiobra/contracts';
import { useStored } from '@/hooks/use-stored';
import { loadSkills, SKILLS_KEY, saveSkills, type LoadedSkills } from '@/utils/skills';

export type SkillsState = { status: 'loading' } | LoadedSkills;

const load = () => loadSkills(browser.storage.local);

/** The saved skills, read again on every change: the run reorders them too. */
export function useSkills(): { state: SkillsState; save: (skills: Skills) => Promise<void> } {
  const state = useStored([SKILLS_KEY], load) ?? { status: 'loading' };
  const save = useCallback((skills: Skills) => saveSkills(browser.storage.local, skills), []);
  return { state, save };
}
