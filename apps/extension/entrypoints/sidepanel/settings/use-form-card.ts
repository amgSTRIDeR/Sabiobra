import { useCallback, useEffect, useState } from 'react';
import { type CardField, formValues } from '@sabiobra/contracts';
import { loadFormCard, saveFormCard, type LoadedFormCard } from '@/utils/form-card';

export type FormCardState = { status: 'loading' } | LoadedFormCard;

export function useFormCard(): { state: FormCardState; save: (fields: CardField[]) => Promise<void> } {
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

  const save = useCallback(async (fields: CardField[]) => {
    await saveFormCard(browser.storage.local, fields);
    setState({ status: 'loaded', fields, card: formValues(fields) });
  }, []);

  return { state, save };
}
