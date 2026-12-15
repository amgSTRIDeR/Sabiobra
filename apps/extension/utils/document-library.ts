import { documentLibrarySchema, EMPTY_DOCUMENT_LIBRARY, type DocumentLibrary } from '@sabiobra/contracts';
import type { SettingsStorage } from './model-setting';

// chrome.storage.local until S1 storage moves it to Dexie (ADR 0003).
const LIBRARY_KEY = 'documents.library';

export type LoadedDocumentLibrary = { status: 'loaded'; library: DocumentLibrary } | { status: 'unreadable' };

export async function loadDocumentLibrary(storage: SettingsStorage): Promise<LoadedDocumentLibrary> {
  const stored = (await storage.get(LIBRARY_KEY))[LIBRARY_KEY];
  if (stored === undefined) return { status: 'loaded', library: EMPTY_DOCUMENT_LIBRARY };
  const parsed = documentLibrarySchema.safeParse(stored);
  // The user's own documents and instructions: report it and never overwrite it silently.
  return parsed.success ? { status: 'loaded', library: parsed.data } : { status: 'unreadable' };
}

export async function saveDocumentLibrary(storage: SettingsStorage, library: DocumentLibrary): Promise<void> {
  await storage.set({ [LIBRARY_KEY]: documentLibrarySchema.parse(library) });
}
