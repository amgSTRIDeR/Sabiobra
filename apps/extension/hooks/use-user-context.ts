import { useCallback } from 'react';
import type { UserContext } from '@sabiobra/contracts';
import { CONTEXT_KEY, loadUserContext, saveUserContext, type LoadedUserContext } from '@/utils/user-context';
import { useStored } from './use-stored';

export type UserContextState = { status: 'loading' } | LoadedUserContext;

const load = () => loadUserContext(browser.storage.local);

/** About me and criteria, kept in step between Options and the side panel. */
export function useUserContext(): { state: UserContextState; save: (context: UserContext) => Promise<void> } {
  const state = useStored([CONTEXT_KEY], load) ?? { status: 'loading' };
  // The storage change reloads the state.
  const save = useCallback((context: UserContext) => saveUserContext(browser.storage.local, context), []);
  return { state, save };
}
