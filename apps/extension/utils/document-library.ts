import { documentLibrarySchema, EMPTY_DOCUMENT_LIBRARY, type DocumentLibrary } from '@sabiobra/contracts';
import { z } from '@sabiobra/contracts/zod';
import type { SettingsStorage } from './model-setting';

// chrome.storage.local until storage moves to Dexie (ADR 0003).
export const LIBRARY_KEY = 'documents.library';

/**
 * Versions 1 and 2 held tracks and general instructions. They are not migrated (ADR 0004): the
 * library starts empty, says so, and the first save replaces them.
 */
const trackLibrarySchema = z.looseObject({ version: z.union([z.literal(1), z.literal(2)]), tracks: z.array(z.unknown()) });

export type LoadedDocumentLibrary = { status: 'loaded'; library: DocumentLibrary; outdated: boolean } | { status: 'unreadable' };

export async function loadDocumentLibrary(storage: SettingsStorage): Promise<LoadedDocumentLibrary> {
  const stored = (await storage.get(LIBRARY_KEY))[LIBRARY_KEY];
  if (stored === undefined) return { status: 'loaded', library: EMPTY_DOCUMENT_LIBRARY, outdated: false };
  if (trackLibrarySchema.safeParse(stored).success) return { status: 'loaded', library: EMPTY_DOCUMENT_LIBRARY, outdated: true };
  const parsed = documentLibrarySchema.safeParse(stored);
  // The user's own documents: report it and never overwrite it silently.
  return parsed.success ? { status: 'loaded', library: parsed.data, outdated: false } : { status: 'unreadable' };
}

export async function saveDocumentLibrary(storage: SettingsStorage, library: DocumentLibrary): Promise<void> {
  await storage.set({ [LIBRARY_KEY]: documentLibrarySchema.parse(library) });
}
