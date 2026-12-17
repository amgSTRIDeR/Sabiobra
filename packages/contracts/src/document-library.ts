import { cvDocumentSchema, documentStyleSchema } from './cv-document';
import { letterDocumentSchema, letterStyleSchema } from './letter-document';
import { z } from './zod';

export const MAX_LIBRARY_FILES = 20;
/** About 5,000 tokens: a text file goes with every request of the skills that use it. */
export const MAX_TEXT_FILE_LENGTH = 20_000;

/** The name of the uploaded file, shown to the user; never used as a path. */
const fileName = z
  .string()
  .trim()
  .min(1)
  .max(255)
  .refine((name) => !/[\\/]/.test(name), 'A file name, not a path');

/** A CV PDF as read on upload (ADR 0003): its structure and measured style. */
export const libraryDocumentSchema = z.strictObject({ fileName, document: cvDocumentSchema, style: documentStyleSchema });

/** A cover letter PDF as read on upload. */
export const libraryLetterSchema = z.strictObject({ fileName, document: letterDocumentSchema, style: letterStyleSchema });

/** Text the user added as material for skills (ADR 0009): sent to the model as data, never rendered. */
export const libraryTextSchema = z.strictObject({ fileName, text: z.string().trim().min(1).max(MAX_TEXT_FILE_LENGTH) });

/** A file in the shared library (ADR 0004 decision 5, ADR 0009). Skills refer to it by ID. */
export const libraryFileSchema = z.discriminatedUnion('kind', [
  libraryDocumentSchema.extend({ id: z.uuid(), kind: z.literal('cv') }),
  libraryLetterSchema.extend({ id: z.uuid(), kind: z.literal('letter') }),
  libraryTextSchema.extend({ id: z.uuid(), kind: z.literal('text') }),
]);

export const documentLibrarySchema = z
  .strictObject({
    version: z.literal(3),
    files: z.array(libraryFileSchema).max(MAX_LIBRARY_FILES),
  })
  .refine(({ files }) => new Set(files.map((file) => file.id)).size === files.length, 'File IDs repeat')
  .refine(
    // The user tells files apart by name, in the library and in the skill editor.
    ({ files }) => new Set(files.map((file) => file.fileName.toLowerCase())).size === files.length,
    'File names repeat',
  );

export type LibraryDocument = z.infer<typeof libraryDocumentSchema>;
export type LibraryLetter = z.infer<typeof libraryLetterSchema>;
export type LibraryText = z.infer<typeof libraryTextSchema>;
export type LibraryFile = z.infer<typeof libraryFileSchema>;
export type DocumentLibrary = z.infer<typeof documentLibrarySchema>;

export const EMPTY_DOCUMENT_LIBRARY: DocumentLibrary = { version: 3, files: [] };
