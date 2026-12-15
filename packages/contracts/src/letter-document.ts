import { documentHeaderSchema, marginsFit, pageAndHeaderStyle, runsSchema } from './cv-document';
import { z } from './zod';

/**
 * A cover letter read from the user's PDF (ADR 0003): the CV header, then paragraphs. A paragraph
 * is a list of lines with hard breaks, so that a sign-off such as "Best regards," and the name
 * stays on two lines; each line wraps on its own.
 */
export const letterDocumentSchema = z.strictObject({
  version: z.literal(1),
  header: documentHeaderSchema,
  paragraphs: z.array(z.array(runsSchema).min(1).max(20)).min(1).max(40),
});

const distance = z.number().min(0).max(200);

/** The measured design of a letter; distances are baseline to baseline, in PDF points. */
export const letterStyleSchema = z
  .strictObject({
    ...pageAndHeaderStyle,
    /** A full-width rule under the header: its top `offset` below the last header baseline. */
    headerRule: z.strictObject({ offset: distance, thickness: z.number().positive().max(10) }).nullable(),
    /** From the last header line to the first paragraph. */
    afterHeader: distance,
    body: z.strictObject({ size: z.number().positive().max(72), lineGap: distance }),
    paragraphGap: distance,
    link: z.strictObject({ underline: z.boolean() }),
  })
  .refine(marginsFit, 'Margins leave no room for text');

export type LetterDocument = z.infer<typeof letterDocumentSchema>;
export type LetterStyle = z.infer<typeof letterStyleSchema>;
