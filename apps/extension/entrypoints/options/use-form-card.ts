import { useCallback, useEffect, useState } from 'react';
import type { FormCard } from '@sabiobra/contracts';
import { loadFormCard, saveFormCard, type LoadedFormCard } from '@/utils/form-card';

export type FormCardState = { status: 'loading' } | LoadedFormCard;

export function useFormCard(): { state: FormCardState; save: (card: FormCard) => Promise<void> } {
  const [state, setState] = useState<FormCardState>({ status: 'loading' });

  useEffect(() => {
    let disposed = false;
    void loadFormCard(browser.storage.local).then((loaded) => {
      if (!disposed) setState(loaded);
    });
    return () => {
      disposed = true;
    };
  }, []);

  const save = useCallback(async (card: FormCard) => {
    await saveFormCard(browser.storage.local, card);
    setState({ status: 'loaded', card });
  }, []);

  return { state, save };
}
