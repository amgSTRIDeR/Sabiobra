import { MAX_LIBRARY_FILES, type DocumentLibrary, type LibraryFile } from '@sabiobra/contracts';

/** A change the user asked for that the library does not allow; the message is shown as is. */
export class LibraryEditError extends Error {}

type NewFile = LibraryFile extends infer File ? (File extends LibraryFile ? Omit<File, 'id'> : never) : never;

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
