import { z } from './zod';

/**
 * A CV or cover letter read from the user's PDF and rendered back in the same design (ADR 0003).
 * Content and style are kept apart: the model edits content only, the style is measured once.
 */

const link = z
  .string()
  .max(2_000)
  .refine((value) => /^(https?:|mailto:|tel:)/i.test(value), 'Only http, https, mailto and tel links');

export const textRunSchema = z.strictObject({
  text: z.string().min(1).max(4_000),
  bold: z.boolean().optional(),
  link: link.optional(),
});

/** One line of text, as runs that differ in weight or link. */
export const runsSchema = z.array(textRunSchema).min(1).max(200);

export const cvBlockSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('paragraph'), runs: runsSchema }),
  z.strictObject({ kind: z.literal('bullet'), runs: runsSchema }),
  /** "Title | Employer" on the left, dates on the right. */
  z.strictObject({ kind: z.literal('entry'), title: runsSchema, dates: z.array(textRunSchema).max(10) }),
]);

export const cvSectionSchema = z.strictObject({
  heading: z.string().trim().min(1).max(100),
  blocks: z.array(cvBlockSchema).max(200),
});

export const documentHeaderSchema = z.strictObject({
  name: z.string().trim().min(1).max(100),
  /** Headline, location, contacts: whatever the base document puts under the name. */
  lines: z.array(runsSchema).max(6),
});

export const cvDocumentSchema = z.strictObject({
  version: z.literal(1),
  header: documentHeaderSchema,
  sections: z.array(cvSectionSchema).max(30),
});

const size = z.number().positive().max(72);
const distance = z.number().min(0).max(200);
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const align = z.enum(['left', 'center']);

/** Style fields shared by CVs and cover letters, which share their header. */
export const pageAndHeaderStyle = {
  version: z.literal(1),
  page: z.strictObject({ width: z.number().positive().max(2_000), height: z.number().positive().max(2_000) }),
  margins: z.strictObject({ top: distance, right: distance, bottom: distance, left: distance }),
  colors: z.strictObject({ text: color, link: color, rule: color }),
  /** The name baseline is `margins.top` below the top edge of the first page. */
  name: z.strictObject({ size, align }),
  headerLines: z.strictObject({ align, lines: z.array(z.strictObject({ size, gap: distance })).max(6) }),
};

export const marginsFit = (style: {
  page: { width: number; height: number };
  margins: { top: number; right: number; bottom: number; left: number };
}) => style.margins.left + style.margins.right < style.page.width && style.margins.top + style.margins.bottom < style.page.height;

/**
 * The measured design of a document. Vertical distances are baseline to baseline, in PDF points,
 * which is what a PDF records and what the renderer needs.
 */
export const documentStyleSchema = z
  .strictObject({
    ...pageAndHeaderStyle,
    /** From the last header line to the first heading. */
    afterHeader: distance,
    heading: z.strictObject({
      size,
      gapBefore: distance,
      gapAfter: distance,
      rule: z.strictObject({ offset: distance, thickness: z.number().positive().max(10) }).nullable(),
    }),
    body: z.strictObject({ size, lineGap: distance }),
    blockGap: distance,
    entryGap: distance,
    bullet: z.strictObject({ markerOffset: distance, markerRadius: z.number().positive().max(10), textOffset: distance }),
    link: z.strictObject({ underline: z.boolean() }),
  })
  .refine(marginsFit, 'Margins leave no room for text');

export type TextRun = z.infer<typeof textRunSchema>;
export type CvBlock = z.infer<typeof cvBlockSchema>;
export type CvSection = z.infer<typeof cvSectionSchema>;
export type CvDocument = z.infer<typeof cvDocumentSchema>;
export type DocumentStyle = z.infer<typeof documentStyleSchema>;

export function plainText(runs: readonly TextRun[]): string {
  return runs.map((run) => run.text).join('');
}
