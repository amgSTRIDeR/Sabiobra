import { useCallback, useEffect, useState } from 'react';
import type { UserContext } from '@sabiobra/contracts';
import { loadUserContext, saveUserContext, type LoadedUserContext } from '@/utils/user-context';

export type UserContextState = { status: 'loading' } | LoadedUserContext;

export function useUserContext(): { state: UserContextState; save: (context: UserContext) => Promise<void> } {
  const [state, setState] = useState<UserContextState>({ status: 'loading' });

  useEffect(() => {
    let disposed = false;
    void loadUserContext(browser.storage.local).then((loaded) => {
      if (!disposed) setState(loaded);
    });
    return () => {
      disposed = true;
    };
  }, []);

  const save = useCallback(async (context: UserContext) => {
    await saveUserContext(browser.storage.local, context);
    setState({ status: 'loaded', context });
  }, []);

  return { state, save };
}
