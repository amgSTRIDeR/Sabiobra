import { describe, expect, it } from 'vitest';
import { EMPTY_DOCUMENT_LIBRARY, type DocumentLibrary } from '@sabiobra/contracts';
import { loadDocumentLibrary, saveDocumentLibrary } from './document-library';
import type { SettingsStorage } from './model-setting';

function memoryStorage(initial: Record<string, unknown> = {}): SettingsStorage & { data: Record<string, unknown> } {
  const data = { ...initial };
  return {
    data,
    get: async (keys) => Object.fromEntries((Array.isArray(keys) ? keys : [keys]).map((key) => [key, data[key]])),
    set: async (items) => {
      Object.assign(data, items);
    },
  };
}

const library: DocumentLibrary = {
  version: 2,
  instructions: { shared: 'Never change dates or employers.', cv: '', letter: '' },
  tracks: [
    {
      id: '6f1d2c1e-2b7a-4c1e-9d55-6a0b8f3e2c11',
      name: 'Backend Engineer (Go)',
      instructions: 'Lead with APIs.',
      cv: null,
      letter: null,
    },
  ],
};

describe('document library storage', () => {
  it('round-trips a saved library', async () => {
    const storage = memoryStorage();

    await saveDocumentLibrary(storage, library);

    await expect(loadDocumentLibrary(storage)).resolves.toEqual({ status: 'loaded', library });
  });

  it('starts empty when nothing was saved', async () => {
    await expect(loadDocumentLibrary(memoryStorage())).resolves.toEqual({ status: 'loaded', library: EMPTY_DOCUMENT_LIBRARY });
  });

  it('moves the single general instruction of the first version into the shared part', async () => {
    const storage = memoryStorage({
      'documents.library': { version: 1, generalInstruction: 'Never change dates or employers.', tracks: library.tracks },
    });

    await expect(loadDocumentLibrary(storage)).resolves.toEqual({ status: 'loaded', library });
  });

  it('reports an unreadable library and leaves it untouched', async () => {
    const stored = { version: 3, generalInstruction: 'my text', tracks: [] };
    const storage = memoryStorage({ 'documents.library': stored });

    await expect(loadDocumentLibrary(storage)).resolves.toEqual({ status: 'unreadable' });
    expect(storage.data['documents.library']).toEqual(stored);
  });

  it('refuses to save an invalid library and keeps the stored one', async () => {
    const storage = memoryStorage();
    await saveDocumentLibrary(storage, library);
    const duplicate = { ...library, tracks: [...library.tracks, { ...library.tracks[0]!, id: crypto.randomUUID() }] };

    await expect(saveDocumentLibrary(storage, duplicate)).rejects.toThrow();
    await expect(loadDocumentLibrary(storage)).resolves.toEqual({ status: 'loaded', library });
  });
});
