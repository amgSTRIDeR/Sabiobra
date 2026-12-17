import { useCallback, useEffect, useState } from 'react';
import type { Skills } from '@sabiobra/contracts';
import { loadSkills, saveSkills, type LoadedSkills } from '@/utils/skills';

export type SkillsState = { status: 'loading' } | LoadedSkills;

export function useSkills(): { state: SkillsState; save: (skills: Skills) => Promise<void> } {
  const [state, setState] = useState<SkillsState>({ status: 'loading' });

  useEffect(() => {
    let disposed = false;
    void loadSkills(browser.storage.local).then((loaded) => {
      if (!disposed) setState(loaded);
    });
    return () => {
      disposed = true;
    };
  }, []);

  const save = useCallback(async (skills: Skills) => {
    await saveSkills(browser.storage.local, skills);
    setState({ status: 'loaded', skills });
  }, []);

  return { state, save };
}
