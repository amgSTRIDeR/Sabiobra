import { useCallback, useEffect, useState } from 'react';
import type { DocumentLibrary } from '@sabiobra/contracts';
import { loadDocumentLibrary, saveDocumentLibrary, type LoadedDocumentLibrary } from '@/utils/document-library';

export type DocumentLibraryState = { status: 'loading' } | LoadedDocumentLibrary;

export function useDocumentLibrary(): { state: DocumentLibraryState; save: (library: DocumentLibrary) => Promise<void> } {
  const [state, setState] = useState<DocumentLibraryState>({ status: 'loading' });

  useEffect(() => {
    let disposed = false;
    void loadDocumentLibrary(browser.storage.local).then((loaded) => {
      if (!disposed) setState(loaded);
    });
    return () => {
      disposed = true;
    };
  }, []);

  const save = useCallback(async (library: DocumentLibrary) => {
    await saveDocumentLibrary(browser.storage.local, library);
    setState({ status: 'loaded', library, outdated: false });
  }, []);

  return { state, save };
}
