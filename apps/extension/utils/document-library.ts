import { documentLibrarySchema, EMPTY_DOCUMENT_LIBRARY, trackSchema, type DocumentLibrary } from '@sabiobra/contracts';
import { z } from '@sabiobra/contracts/zod';
import type { SettingsStorage } from './model-setting';

// chrome.storage.local until S1 storage moves it to Dexie (ADR 0003).
const LIBRARY_KEY = 'documents.library';

/** Version 1 kept one general instruction; version 2 splits it by the prompts that use it. */
const libraryV1Schema = z.strictObject({
  version: z.literal(1),
  generalInstruction: z.string(),
  tracks: z.array(trackSchema),
});

export type LoadedDocumentLibrary = { status: 'loaded'; library: DocumentLibrary } | { status: 'unreadable' };

export async function loadDocumentLibrary(storage: SettingsStorage): Promise<LoadedDocumentLibrary> {
  const stored = (await storage.get(LIBRARY_KEY))[LIBRARY_KEY];
  if (stored === undefined) return { status: 'loaded', library: EMPTY_DOCUMENT_LIBRARY };
  const v1 = libraryV1Schema.safeParse(stored);
  // The old text goes into the shared part whole; the user splits it on the Documents page.
  const current = v1.success
    ? { version: 2, instructions: { shared: v1.data.generalInstruction, cv: '', letter: '' }, tracks: v1.data.tracks }
    : stored;
  const parsed = documentLibrarySchema.safeParse(current);
  // The user's own documents and instructions: report it and never overwrite it silently.
  return parsed.success ? { status: 'loaded', library: parsed.data } : { status: 'unreadable' };
}

export async function saveDocumentLibrary(storage: SettingsStorage, library: DocumentLibrary): Promise<void> {
  await storage.set({ [LIBRARY_KEY]: documentLibrarySchema.parse(library) });
}
