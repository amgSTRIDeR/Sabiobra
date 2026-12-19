import { z } from './zod';

export const formFieldKindSchema = z.enum([
  'text',
  'email',
  'tel',
  'url',
  'number',
  'date',
  'textarea',
  'select',
  'checkbox',
  'radio-group',
  'checkbox-group',
  /** A custom select or autocomplete: its options show only once it is opened, so the value is the option's text. */
  'combobox',
]);

/**
 * Why a field is left to the user (PROJECT.md §10.6, ADR 0010): `sensitive` is a denylisted category
 * (passwords, one-time codes, payment data, ID numbers), `consent` a legal consent the user gives, `file` an upload, `widget` a control
 * the engine cannot drive, such as a date picker or an input type it does not fill, `hidden` a field drawn where people
 * cannot see it, likely a honeypot for bots: shown to the user, never filled.
 */
export const unsupportedReasonSchema = z.enum(['sensitive', 'consent', 'file', 'widget', 'hidden']);

export const MAX_FORM_FIELDS = 300;
export const MAX_FIELD_OPTIONS = 200;

const fieldIdSchema = z.string().regex(/^f[1-9]\d*$/);

export const formFieldOptionSchema = z.strictObject({
  value: z.string().max(200),
  label: z.string().max(200),
});

/** One field as the page script describes it. Its current value is never part of it. */
export const formFieldSchema = z.strictObject({
  /** Opaque and local to one inspection: the page script keeps the element it stands for. */
  id: fieldIdSchema,
  kind: formFieldKindSchema,
  label: z.string().max(300),
  name: z.string().max(200),
  autocomplete: z.string().max(100),
  placeholder: z.string().max(200),
  required: z.boolean(),
  maxLength: z.number().int().positive().nullable(),
  options: z.array(formFieldOptionSchema).max(MAX_FIELD_OPTIONS),
  /** Whether the field holds a value already; `null` for an unsupported field, which is not read. */
  filled: z.boolean().nullable(),
  unsupported: unsupportedReasonSchema.nullable(),
});

/** The fields of the page's top document, in document order (PROJECT.md §10.6). */
export const formInspectionSchema = z
  .strictObject({
    origin: z.string().max(300),
    fields: z.array(formFieldSchema).max(MAX_FORM_FIELDS),
    truncated: z.boolean(),
  })
  .refine((inspection) => new Set(inspection.fields.map((field) => field.id)).size === inspection.fields.length, {
    message: 'Field ids must be unique',
    path: ['fields'],
  })
  .refine((inspection) => inspection.fields.every((field) => field.unsupported === null || field.filled === null), {
    message: 'An unsupported field is not read',
    path: ['fields'],
  });

export type FormFieldKind = z.infer<typeof formFieldKindSchema>;
export type UnsupportedReason = z.infer<typeof unsupportedReasonSchema>;
export type FormFieldOption = z.infer<typeof formFieldOptionSchema>;
export type FormField = z.infer<typeof formFieldSchema>;
export type FormInspection = z.infer<typeof formInspectionSchema>;
