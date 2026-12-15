import { cvDocumentSchema, documentStyleSchema } from './cv-document';
import { letterDocumentSchema, letterStyleSchema } from './letter-document';
import { z } from './zod';

/** The general instruction holds the user's whole CV and letter policy (ADR 0003). */
export const MAX_GENERAL_INSTRUCTION_LENGTH = 20_000;
export const MAX_TRACK_INSTRUCTIONS_LENGTH = 10_000;

/** The name of the uploaded file, shown to the user; never used as a path. */
const fileName = z
  .string()
  .trim()
  .min(1)
  .max(255)
  .refine((name) => !/[\\/]/.test(name), 'A file name, not a path');

export const libraryDocumentSchema = z.strictObject({ fileName, document: cvDocumentSchema, style: documentStyleSchema });

export const libraryLetterSchema = z.strictObject({ fileName, document: letterDocumentSchema, style: letterStyleSchema });

/** A direction the user applies for, with its own base CV, cover letter and instructions. */
export const trackSchema = z.strictObject({
  id: z.uuid(),
  name: z.string().trim().min(1).max(100),
  instructions: z.string().max(MAX_TRACK_INSTRUCTIONS_LENGTH),
  cv: libraryDocumentSchema.nullable(),
  letter: libraryLetterSchema.nullable(),
});

export const documentLibrarySchema = z
  .strictObject({
    version: z.literal(1),
    generalInstruction: z.string().max(MAX_GENERAL_INSTRUCTION_LENGTH),
    tracks: z.array(trackSchema).max(20),
  })
  .refine((library) => new Set(library.tracks.map((track) => track.id)).size === library.tracks.length, 'Track IDs repeat')
  .refine(
    (library) => new Set(library.tracks.map((track) => track.name.toLowerCase())).size === library.tracks.length,
    'Track names repeat',
  );

export type LibraryDocument = z.infer<typeof libraryDocumentSchema>;
export type LibraryLetter = z.infer<typeof libraryLetterSchema>;
export type Track = z.infer<typeof trackSchema>;
export type DocumentLibrary = z.infer<typeof documentLibrarySchema>;

export const EMPTY_DOCUMENT_LIBRARY: DocumentLibrary = { version: 1, generalInstruction: '', tracks: [] };
