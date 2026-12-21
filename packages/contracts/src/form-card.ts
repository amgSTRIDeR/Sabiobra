import { z } from './zod';

const text = (max: number) => z.string().trim().max(max);
const yesNo = z.enum(['yes', 'no']).nullable();

/** The usual fields every card starts with, as a template: the user may remove any of them. */
export const USUAL_FORM_FIELDS = [
  'fullName',
  'email',
  'phone',
  'city',
  'country',
  'workAuthorization',
  'needsSponsorship',
  'willingToRelocate',
  'noticePeriod',
  'availableFrom',
  'salaryExpectation',
] as const;
export type UsualFormField = (typeof USUAL_FORM_FIELDS)[number];

/**
 * Values Autofill inserts into application forms (PROJECT.md §9.1). Code inserts them; the model
 * only maps ambiguous fields to these keys. Empty text and `null` mean "not given": the field stays
 * `needs_input`. Passwords, ID numbers and other categories of §10.6 never belong here.
 */
export const formCardSchema = z
  .strictObject({
    fullName: text(100),
    email: z
      .string()
      .trim()
      .pipe(z.union([z.literal(''), z.email().max(254)])),
    phone: text(40).regex(/^[+\d\s().-]*$/, 'Digits, spaces, + ( ) . - only'),
    links: z
      .array(
        z.strictObject({
          label: text(50).min(1),
          url: z.url({ protocol: /^https$/ }).max(2_000),
        }),
      )
      .max(10),
    city: text(100),
    country: text(100),
    workAuthorization: text(300),
    needsSponsorship: yesNo,
    willingToRelocate: yesNo,
    noticePeriod: text(100),
    /** A calendar date, `YYYY-MM-DD`. */
    availableFrom: z.iso.date().nullable(),
    salaryExpectation: text(100),
    /**
     * The user's own fields (ADR 0011), such as "Instagram handle": filled into a form field whose label
     * names them. Cards saved before have none.
     */
    custom: z
      .array(z.strictObject({ label: text(60).min(1), value: text(500).min(1) }))
      .max(30)
      .refine((fields) => new Set(fields.map((field) => field.label.toLowerCase())).size === fields.length, 'Field names repeat')
      .default([]),
    /** The usual fields the user removed: kept empty and not shown. Cards saved before have none. */
    hidden: z
      .array(z.enum(USUAL_FORM_FIELDS))
      .refine((keys) => new Set(keys).size === keys.length, 'Fields repeat')
      .default([]),
  })
  .superRefine((card, context) => {
    for (const key of card.hidden) {
      if (card[key] !== '' && card[key] !== null) {
        context.addIssue({ code: 'custom', path: [key], message: 'A removed field holds no value' });
      }
    }
  });

export type FormCard = z.infer<typeof formCardSchema>;

export const EMPTY_FORM_CARD: FormCard = {
  fullName: '',
  email: '',
  phone: '',
  links: [],
  city: '',
  country: '',
  workAuthorization: '',
  needsSponsorship: null,
  willingToRelocate: null,
  noticePeriod: '',
  availableFrom: null,
  salaryExpectation: '',
  custom: [],
  hidden: [],
};
