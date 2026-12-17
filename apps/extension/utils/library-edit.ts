import { MAX_LIBRARY_FILES, MAX_TEXT_FILE_LENGTH, type DocumentLibrary, type LibraryFile } from '@sabiobra/contracts';

/** A change the user asked for that the library does not allow; the message is shown as is. */
export class LibraryEditError extends Error {}

export type NewFile = LibraryFile extends infer File ? (File extends LibraryFile ? Omit<File, 'id'> : never) : never;

export function addFile(library: DocumentLibrary, file: NewFile): DocumentLibrary {
  if (library.files.length >= MAX_LIBRARY_FILES)
    throw new LibraryEditError(`The library holds at most ${MAX_LIBRARY_FILES} files.`);
  const name = file.fileName.toLowerCase();
  if (library.files.some((kept) => kept.fileName.toLowerCase() === name)) {
    throw new LibraryEditError(`A file named "${file.fileName}" is already in the library. Delete it first, or rename the PDF.`);
  }
  return { ...library, files: [...library.files, { ...file, id: crypto.randomUUID() } as LibraryFile] };
}

export function removeFile(library: DocumentLibrary, id: string): DocumentLibrary {
  if (!library.files.some((file) => file.id === id)) throw new Error(`No file ${id}`);
  return { ...library, files: library.files.filter((file) => file.id !== id) };
}

/** Text the user pasted or uploaded as material (ADR 0009), checked before it joins the library. */
export function textFile(fileName: string, text: string): { ok: true; file: NewFile } | { ok: false; reason: string } {
  const name = fileName.trim();
  const body = text.trim();
  if (name === '') return { ok: false, reason: 'Enter a name for the text.' };
  if (body === '') return { ok: false, reason: 'The text is empty.' };
  if (body.length > MAX_TEXT_FILE_LENGTH) {
    return {
      ok: false,
      reason: `The text is longer than ${MAX_TEXT_FILE_LENGTH.toLocaleString('en-US')} characters. Shorten it or split it into several files.`,
    };
  }
  return { ok: true, file: { kind: 'text', fileName: name, text: body } };
}
