import { describe, expect, it } from 'vitest';
import { documentLibrarySchema, EMPTY_DOCUMENT_LIBRARY, MAX_LIBRARY_FILES, MAX_TEXT_FILE_LENGTH } from './document-library';

const cv = {
  fileName: 'Jordan_Rivera_CV_Backend_Engineer_Go.pdf',
  document: { version: 1, header: { name: 'Jordan Rivera', lines: [] }, sections: [] },
  style: {
    version: 1,
    page: { width: 612, height: 792 },
    margins: { top: 44, right: 36, bottom: 36, left: 36 },
    colors: { text: '#111111', link: '#1a56a6', rule: '#555555' },
    name: { size: 21, align: 'center' },
    headerLines: {
      align: 'center',
      lines: [
        { size: 11, gap: 16.5 },
        { size: 9.6, gap: 13.5 },
        { size: 9.6, gap: 12 },
      ],
    },
    afterHeader: 16.5,
    heading: { size: 10.6, gapBefore: 17, gapAfter: 15, rule: { offset: 3, thickness: 0.75 } },
    body: { size: 9.8, lineGap: 12 },
    blockGap: 12,
    entryGap: 13,
    bullet: { markerOffset: 6, markerRadius: 1.2, textOffset: 14 },
    link: { underline: true },
  },
};

const { blockGap: _block, entryGap: _entry, bullet: _bullet, heading: _heading, ...letterShared } = cv.style;

const cvFile = { ...cv, id: '6f1d2c1e-2b7a-4c1e-9d55-6a0b8f3e2c11', kind: 'cv' };

const letterFile = {
  id: '9a7c3e1f-5b2d-4e8a-8c6f-1d0e2b4a6c83',
  kind: 'letter',
  fileName: 'Jordan_Rivera_Cover_Letter.pdf',
  document: { version: 1, header: cv.document.header, paragraphs: [[[{ text: 'Hello,' }]]] },
  style: { ...letterShared, headerRule: null, afterHeader: 30, paragraphGap: 24 },
};

const textFile = {
  id: '2c4e6a8b-1d3f-4a5c-9e7b-0f2d4c6e8a1b',
  kind: 'text',
  fileName: 'Projects.md',
  text: 'Payments platform: cut settlement time from 2 days to 2 hours.',
};

const withFiles = (...files: unknown[]) => ({ version: 3, files });

describe('documentLibrarySchema', () => {
  it('accepts CVs and letters in one list, and the empty default', () => {
    const library = withFiles(cvFile, letterFile, { ...cvFile, id: crypto.randomUUID(), fileName: 'Data_Engineer_CV.pdf' });

    expect(documentLibrarySchema.parse(library)).toEqual(library);
    expect(documentLibrarySchema.parse(EMPTY_DOCUMENT_LIBRARY)).toEqual(EMPTY_DOCUMENT_LIBRARY);
  });

  it('keeps a text file next to PDFs, as material for skills (ADR 0009)', () => {
    const library = withFiles(cvFile, textFile);

    expect(documentLibrarySchema.parse(library)).toEqual(library);
  });

  it.each([
    // Version 2 kept tracks and general instructions; they are not migrated (ADR 0004).
    ['the second version of the library', { version: 2, instructions: { shared: '', cv: '', letter: '' }, tracks: [] }],
    ['a letter stored as a CV', withFiles({ ...letterFile, kind: 'cv' })],
    ['a CV stored as a letter', withFiles({ ...cvFile, kind: 'letter' })],
    ['an unknown kind', withFiles({ ...cvFile, kind: 'photo' })],
    ['a file ID that is not a UUID', withFiles({ ...cvFile, id: '1' })],
    ['two files with one ID', withFiles(cvFile, { ...letterFile, id: cvFile.id })],
    ['two files with one name in another case', withFiles(cvFile, { ...letterFile, fileName: cvFile.fileName.toLowerCase() })],
    ['a file name with a path', withFiles({ ...cvFile, fileName: '../cv.pdf' })],
    ['an empty text file', withFiles({ ...textFile, text: '  ' })],
    ['a text file over the limit', withFiles({ ...textFile, text: 'x'.repeat(MAX_TEXT_FILE_LENGTH + 1) })],
    ['an extra field on a file', withFiles({ ...cvFile, skillId: 'x' })],
    [
      `more than ${MAX_LIBRARY_FILES} files`,
      withFiles(
        ...Array.from({ length: MAX_LIBRARY_FILES + 1 }, (_, i) => ({
          ...cvFile,
          id: crypto.randomUUID(),
          fileName: `${i}.pdf`,
        })),
      ),
    ],
  ])('rejects %s', (_case, input) => {
    expect(documentLibrarySchema.safeParse(input).success).toBe(false);
  });
});
