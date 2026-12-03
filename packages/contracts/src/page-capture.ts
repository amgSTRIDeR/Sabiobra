import { z } from './zod';

export const textBlockKindSchema = z.enum(['heading', 'list-item', 'text']);

export const textBlockSchema = z.strictObject({
  id: z.string().regex(/^b[1-9]\d*$/),
  kind: textBlockKindSchema,
  text: z.string().min(1),
});

/** Visible text of a page, captured by the content script (PROJECT.md §7.2). */
export const pageCaptureSchema = z.strictObject({
  url: z.string(),
  title: z.string(),
  language: z.string().nullable(),
  blocks: z.array(textBlockSchema),
  truncated: z.boolean(),
});

export type TextBlockKind = z.infer<typeof textBlockKindSchema>;
export type TextBlock = z.infer<typeof textBlockSchema>;
export type PageCapture = z.infer<typeof pageCaptureSchema>;
