import type { DocumentLibrary } from '@sabiobra/contracts';
import { LIBRARY_KEY, loadDocumentLibrary } from '@/utils/document-library';
import { useStored } from './use-stored';

const load = async () => {
  const loaded = await loadDocumentLibrary(browser.storage.local);
  return loaded.status === 'loaded' ? loaded.library : 'unreadable';
};

/** The user's library for the side panel, kept in step with its settings; null while reading. */
export function useSavedLibrary(): DocumentLibrary | 'unreadable' | null {
  return useStored([LIBRARY_KEY], load) ?? null;
}
