import { describe, expect, it } from 'vitest';
import { EMPTY_DOCUMENT_LIBRARY, type DocumentLibrary, type LibraryFile } from '@sabiobra/contracts';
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

const cv: LibraryFile = {
  id: '6f1d2c1e-2b7a-4c1e-9d55-6a0b8f3e2c11',
  kind: 'cv',
  fileName: 'Jordan_Rivera_CV.pdf',
  document: { version: 1, header: { name: 'Jordan Rivera', lines: [] }, sections: [] },
  style: {
    version: 1,
    page: { width: 612, height: 792 },
    margins: { top: 44, right: 36, bottom: 36, left: 36 },
    colors: { text: '#111111', link: '#1a56a6', rule: '#555555' },
    name: { size: 21, align: 'center' },
    headerLines: { align: 'center', lines: [] },
    afterHeader: 16.5,
    heading: { size: 10.6, gapBefore: 17, gapAfter: 15, rule: null },
    body: { size: 9.8, lineGap: 12 },
    blockGap: 12,
    entryGap: 13,
    bullet: { markerOffset: 6, markerRadius: 1.2, textOffset: 14 },
    link: { underline: true },
  },
};

const library: DocumentLibrary = { version: 3, files: [cv] };

/** A library of version 2, as the Documents page of ADR 0003 saved it. */
const trackLibrary = {
  version: 2,
  instructions: { shared: 'Never change dates or employers.', cv: '', letter: '' },
  tracks: [{ id: cv.id, name: 'Backend Engineer (Go)', instructions: 'Lead with APIs.', cv: null, letter: null }],
};

describe('document library storage', () => {
  it('round-trips a saved library', async () => {
    const storage = memoryStorage();

    await saveDocumentLibrary(storage, library);

    await expect(loadDocumentLibrary(storage)).resolves.toEqual({ status: 'loaded', library, outdated: false });
  });

  it('starts empty when nothing was saved', async () => {
    await expect(loadDocumentLibrary(memoryStorage())).resolves.toEqual({
      status: 'loaded',
      library: EMPTY_DOCUMENT_LIBRARY,
      outdated: false,
    });
  });

  it.each([
    ['the track library of version 2', trackLibrary],
    ['the first library version', { version: 1, generalInstruction: 'my text', tracks: [] }],
  ])('starts empty and says so over %s, which the first save replaces', async (_case, stored) => {
    const storage = memoryStorage({ 'documents.library': stored });

    await expect(loadDocumentLibrary(storage)).resolves.toEqual({
      status: 'loaded',
      library: EMPTY_DOCUMENT_LIBRARY,
      outdated: true,
    });
    expect(storage.data['documents.library']).toEqual(stored);

    await saveDocumentLibrary(storage, library);
    await expect(loadDocumentLibrary(storage)).resolves.toEqual({ status: 'loaded', library, outdated: false });
  });

  it.each([
    ['an unknown version', { version: 4, files: [] }],
    ['a broken current version', { version: 3, files: [{ ...cv, id: 'x' }] }],
    ['a broken old version', { version: 2, tracks: 'x' }],
    ['not an object', 'documents'],
  ])('reports %s as unreadable and leaves it untouched', async (_case, stored) => {
    const storage = memoryStorage({ 'documents.library': stored });

    await expect(loadDocumentLibrary(storage)).resolves.toEqual({ status: 'unreadable' });
    expect(storage.data['documents.library']).toEqual(stored);
  });

  it('refuses to save an invalid library and keeps the stored one', async () => {
    const storage = memoryStorage();
    await saveDocumentLibrary(storage, library);
    const duplicate: DocumentLibrary = { ...library, files: [cv, { ...cv, fileName: 'Other.pdf' }] };

    await expect(saveDocumentLibrary(storage, duplicate)).rejects.toThrow();
    await expect(loadDocumentLibrary(storage)).resolves.toEqual({ status: 'loaded', library, outdated: false });
  });
});
