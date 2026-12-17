import { describe, expect, it } from 'vitest';
import {
  EMPTY_DOCUMENT_LIBRARY,
  MAX_LIBRARY_FILES,
  MAX_TEXT_FILE_LENGTH,
  type DocumentLibrary,
  type LibraryDocument,
} from '@sabiobra/contracts';
import { addFile, LibraryEditError, removeFile, textFile } from './library-edit';

const imported = {
  fileName: 'Jordan_Rivera_CV.pdf',
  document: { version: 1, header: { name: 'Jordan Rivera', lines: [] }, sections: [] },
  style: {},
} as unknown as LibraryDocument;

const named = (fileName: string) => ({ kind: 'cv' as const, ...imported, fileName });

describe('library edits', () => {
  it('adds a file with a new ID and its kind, after the files already there', () => {
    const one = addFile(EMPTY_DOCUMENT_LIBRARY, named('A.pdf'));
    const two = addFile(one, named('B.pdf'));

    expect(two.files.map((file) => [file.fileName, file.kind])).toEqual([
      ['A.pdf', 'cv'],
      ['B.pdf', 'cv'],
    ]);
    expect(two.files[0]?.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(two.files[0]?.id).not.toBe(two.files[1]?.id);
    expect(EMPTY_DOCUMENT_LIBRARY.files).toEqual([]);
  });

  it('refuses a file whose name is taken, in any case', () => {
    const library = addFile(EMPTY_DOCUMENT_LIBRARY, named('Jordan_CV.pdf'));

    expect(() => addFile(library, named('jordan_cv.PDF'))).toThrow(
      new LibraryEditError('A file named "jordan_cv.PDF" is already in the library. Delete it first, or rename the PDF.'),
    );
  });

  it(`refuses more than ${MAX_LIBRARY_FILES} files`, () => {
    let library: DocumentLibrary = EMPTY_DOCUMENT_LIBRARY;
    for (let i = 0; i < MAX_LIBRARY_FILES; i++) library = addFile(library, named(`${i}.pdf`));

    expect(() => addFile(library, named('extra.pdf'))).toThrow(
      new LibraryEditError(`The library holds at most ${MAX_LIBRARY_FILES} files.`),
    );
  });

  it('removes a file by ID, and fails on an unknown one', () => {
    const library = addFile(addFile(EMPTY_DOCUMENT_LIBRARY, named('A.pdf')), named('B.pdf'));
    const [first] = library.files;

    expect(removeFile(library, first!.id).files.map((file) => file.fileName)).toEqual(['B.pdf']);
    expect(() => removeFile(library, crypto.randomUUID())).toThrow(/No file/);
  });
});

describe('textFile', () => {
  it('keeps pasted or uploaded text with its name, trimmed', () => {
    expect(textFile('Projects.md', '  Led a team of 4\n')).toEqual({
      ok: true,
      file: { kind: 'text', fileName: 'Projects.md', text: 'Led a team of 4' },
    });
  });

  it('turns away empty text and text over the limit, with what to do', () => {
    expect(textFile('Notes.txt', ' \n ')).toEqual({ ok: false, reason: 'The text is empty.' });
    expect(textFile('Notes.txt', 'x'.repeat(MAX_TEXT_FILE_LENGTH + 1))).toEqual({
      ok: false,
      reason: `The text is longer than ${MAX_TEXT_FILE_LENGTH.toLocaleString('en-US')} characters. Shorten it or split it into several files.`,
    });
  });

  it('asks for a name', () => {
    expect(textFile('  ', 'text')).toEqual({ ok: false, reason: 'Enter a name for the text.' });
  });
});
