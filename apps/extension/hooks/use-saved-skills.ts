import type { Skill } from '@sabiobra/contracts';
import { loadSkills, SKILLS_KEY } from '@/utils/skills';
import { useStored } from './use-stored';

const load = async () => {
  const loaded = await loadSkills(browser.storage.local);
  return loaded.status === 'loaded' ? loaded.skills.skills : 'unreadable';
};

/** The user's skills for the side panel, kept in step with its settings; null while reading. */
export function useSavedSkills(): Skill[] | 'unreadable' | null {
  return useStored([SKILLS_KEY], load) ?? null;
}
