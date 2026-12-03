import { z } from './zod';

export const textBlockKindSchema = z.enum(['heading', 'list-item', 'text']);

const blockIdSchema = z.string().regex(/^b[1-9]\d*$/);

export const textBlockSchema = z.strictObject({
  id: blockIdSchema,
  kind: textBlockKindSchema,
  text: z.string().min(1),
});

/** Visible text of a page, captured by the content script (PROJECT.md §7.2). */
export const pageCaptureSchema = z
  .strictObject({
    url: z.string(),
    title: z.string(),
    language: z.string().nullable(),
    blocks: z.array(textBlockSchema),
    truncated: z.boolean(),
    /** Blocks with text inside the user's selection on the page, in document order. */
    selectedBlockIds: z.array(blockIdSchema),
  })
  .refine(
    (capture) => {
      const ids = new Set(capture.blocks.map((block) => block.id));
      return capture.selectedBlockIds.every((id) => ids.has(id));
    },
    { message: 'A selected block id does not refer to a captured block', path: ['selectedBlockIds'] },
  );

export type TextBlockKind = z.infer<typeof textBlockKindSchema>;
export type TextBlock = z.infer<typeof textBlockSchema>;
export type PageCapture = z.infer<typeof pageCaptureSchema>;
