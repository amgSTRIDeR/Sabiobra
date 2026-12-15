import { describe, expect, it } from 'vitest';
import { documentLibrarySchema, EMPTY_DOCUMENT_LIBRARY, MAX_GENERAL_INSTRUCTION_LENGTH } from './document-library';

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

const track = {
  id: '6f1d2c1e-2b7a-4c1e-9d55-6a0b8f3e2c11',
  name: 'Backend Engineer (Go)',
  instructions: 'Lead with API work.',
  cv,
  letter: null,
};

describe('documentLibrarySchema', () => {
  it('accepts tracks with and without documents, and the empty default', () => {
    const library = {
      version: 2,
      instructions: { shared: 'Keep dates unchanged.', cv: 'Headline = job title.', letter: '80-150 words.' },
      tracks: [track, { ...track, id: crypto.randomUUID(), name: 'Data Engineer', cv: null }],
    };

    expect(documentLibrarySchema.parse(library)).toEqual(library);
    expect(documentLibrarySchema.parse(EMPTY_DOCUMENT_LIBRARY)).toEqual(EMPTY_DOCUMENT_LIBRARY);
  });

  it('accepts a cover letter in its own letter design', () => {
    const { blockGap: _block, entryGap: _entry, bullet: _bullet, heading: _heading, ...shared } = cv.style;
    const letter = {
      fileName: 'Jordan_Rivera_Cover_Letter.pdf',
      document: { version: 1, header: cv.document.header, paragraphs: [[[{ text: 'Hello,' }]]] },
      style: { ...shared, headerRule: null, afterHeader: 30, paragraphGap: 24 },
    };
    const library = { ...EMPTY_DOCUMENT_LIBRARY, tracks: [{ ...track, letter }] };

    expect(documentLibrarySchema.parse(library)).toEqual(library);
    expect(documentLibrarySchema.safeParse({ ...EMPTY_DOCUMENT_LIBRARY, tracks: [{ ...track, letter: cv }] }).success).toBe(
      false,
    );
  });

  it('accepts general instructions as long as the limit, all parts together', () => {
    const third = Math.floor(MAX_GENERAL_INSTRUCTION_LENGTH / 3);
    const instructions = {
      shared: 'я'.repeat(third),
      cv: 'я'.repeat(third),
      letter: 'я'.repeat(MAX_GENERAL_INSTRUCTION_LENGTH - 2 * third),
    };

    expect(documentLibrarySchema.safeParse({ ...EMPTY_DOCUMENT_LIBRARY, instructions }).success).toBe(true);
  });

  it.each([
    [
      'general instructions over the limit together',
      { ...EMPTY_DOCUMENT_LIBRARY, instructions: { shared: 'x'.repeat(MAX_GENERAL_INSTRUCTION_LENGTH), cv: 'x', letter: '' } },
    ],
    ['the first version of the library', { version: 1, generalInstruction: '', tracks: [] }],
    ['a track without a name', { ...EMPTY_DOCUMENT_LIBRARY, tracks: [{ ...track, name: '  ' }] }],
    ['a track id that is not a UUID', { ...EMPTY_DOCUMENT_LIBRARY, tracks: [{ ...track, id: '1' }] }],
    ['two tracks with one id', { ...EMPTY_DOCUMENT_LIBRARY, tracks: [track, track] }],
    [
      'two tracks with one name',
      { ...EMPTY_DOCUMENT_LIBRARY, tracks: [track, { ...track, id: crypto.randomUUID(), name: 'backend engineer (go)' }] },
    ],
    ['a file name with a path', { ...EMPTY_DOCUMENT_LIBRARY, tracks: [{ ...track, cv: { ...cv, fileName: '../cv.pdf' } }] }],
  ])('rejects %s', (_case, input) => {
    expect(documentLibrarySchema.safeParse(input).success).toBe(false);
  });
});
