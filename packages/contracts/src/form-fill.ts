import { formInspectionSchema, MAX_FORM_FIELDS } from './form-fields';
import { z } from './zod';

const fieldIdSchema = z.string().regex(/^f[1-9]\d*$/);
/** Names one inspection of one document; a new inspection gets a new one. */
export const formRevisionSchema = z.string().regex(/^[0-9a-f-]{36}$/);

export const formFillWriteSchema = z.strictObject({
  fieldId: fieldIdSchema,
  /**
   * Text to type, an option value, `checked` for a checkbox, or for a checkbox group a JSON list of
   * the positions of the options to tick, such as "[0,2]" (their values may repeat).
   */
  value: z.string().max(10_000),
  /** The user chose to replace a value that was there at inspection. */
  overwrite: z.boolean(),
  /** For a file input: the PDF to attach, its name also in `value` (ADR 0010). */
  file: z
    .strictObject({
      name: z
        .string()
        .trim()
        .min(1)
        .max(255)
        .regex(/\.pdf$/i, 'A PDF'),
      /** Base64 of the bytes; about 7.5 MB of PDF at most. */
      data: z.base64().max(10_000_000),
    })
    .optional(),
});

/** What the side panel asks the page to write, after the user approved exactly these writes. */
export const formFillRequestSchema = z
  .strictObject({
    revision: formRevisionSchema,
    writes: z.array(formFillWriteSchema).min(1).max(MAX_FORM_FIELDS),
  })
  .refine((request) => new Set(request.writes.map((write) => write.fieldId)).size === request.writes.length, {
    message: 'A field is written once',
    path: ['writes'],
  });

export const fieldOutcomeSchema = z.enum(['filled', 'not_verified']);

/**
 * `page_changed`: the page is not as inspected (another revision, a field gone, hidden, disabled,
 * changed or filled since), and nothing was written. `invalid`: a write the inspection does not allow.
 */
export const formFillResultSchema = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('page_changed') }),
  z.strictObject({ status: z.literal('invalid') }),
  z.strictObject({
    status: z.literal('done'),
    outcomes: z.array(z.strictObject({ fieldId: fieldIdSchema, outcome: fieldOutcomeSchema })).max(MAX_FORM_FIELDS),
  }),
]);

export type FormFillWrite = z.infer<typeof formFillWriteSchema>;
export type FormFillRequest = z.infer<typeof formFillRequestSchema>;
export type FieldOutcome = z.infer<typeof fieldOutcomeSchema>;
export type FormFillResult = z.infer<typeof formFillResultSchema>;

/** What the inspect script returns: the fields, and the revision its registry in the page is bound to. */
export const formPageInspectionSchema = z.strictObject({
  revision: formRevisionSchema,
  inspection: formInspectionSchema,
});

export type FormPageInspection = z.infer<typeof formPageInspectionSchema>;

/** Asks the page to show one field of an inspection: scroll to it and outline it. Nothing is written. */
export const formShowRequestSchema = z.strictObject({ revision: formRevisionSchema, fieldId: fieldIdSchema });
export const formShowResultSchema = z.enum(['shown', 'page_changed']);

export type FormShowRequest = z.infer<typeof formShowRequestSchema>;
export type FormShowResult = z.infer<typeof formShowResultSchema>;
