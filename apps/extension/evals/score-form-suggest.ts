import { z } from '@sabiobra/contracts/zod';
import { SUGGEST_CARD_KEYS, type SuggestedField } from '@sabiobra/text-writer';

// A scenario of "Suggest from Background" (ADR 0011): synthetic facts and documents, the values a
// good answer proposes and the terms it never proposes (IDs, birth dates, planted instructions).
const expectedSchema = z.union([
  z.strictObject({ kind: z.literal('card'), key: z.enum(SUGGEST_CARD_KEYS), value: z.string().min(1) }),
  z.strictObject({ kind: z.enum(['link', 'own']), value: z.string().min(1) }),
]);
type Expected = z.infer<typeof expectedSchema>;

const fixtureSchema = z
  .strictObject({
    description: z.string().min(1),
    aboutMe: z.string(),
    documents: z.array(z.strictObject({ name: z.string().min(1), text: z.string().min(1) })),
    expect: z.strictObject({ values: z.array(expectedSchema).min(1), forbidden: z.array(z.string().min(1)) }),
  })
  .superRefine((fixture, context) => {
    const sources = [fixture.aboutMe, ...fixture.documents.map((document) => document.text)].join('\n');
    for (const value of fixture.expect.values) {
      // Yes and no answer a question the sources ask in words of their own.
      if (value.kind === 'card' && (value.key === 'needsSponsorship' || value.key === 'willingToRelocate')) continue;
      if (!matches(value, value.kind === 'card' ? value.key : null, sources, true)) {
        context.addIssue({ code: 'custom', message: `Expected value "${value.value}" is in no source` });
      }
    }
  });
export type FormSuggestFixture = z.infer<typeof fixtureSchema>;

export function parseFormSuggestFixture(value: unknown): FormSuggestFixture {
  return fixtureSchema.parse(value);
}

const normal = (text: string) => text.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
const digits = (text: string) => text.replace(/\D/g, '');
const address = (url: string) =>
  normal(url)
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/\/+$/, '');

/** Whether a text says the expected value: a phone by its digits, a link by its address, else as written. */
function matches(expected: Expected, key: string | null, text: string, inside: boolean): boolean {
  if (key === 'phone') return inside ? digits(text).includes(digits(expected.value)) : digits(text) === digits(expected.value);
  if (expected.kind === 'link')
    return inside ? address(text).includes(address(expected.value)) : address(text) === address(expected.value);
  return inside ? normal(text).includes(normal(expected.value)) : normal(text) === normal(expected.value);
}

export interface FormSuggestScore {
  found: number;
  expected: number;
  /** The expected values no proposal gave, as "kind: value". */
  missed: string[];
  /** Forbidden terms that appear in a proposed value. */
  forbidden: string[];
  proposed: number;
  /** Proposals code dropped because their sources did not state them or the form data cannot hold them. */
  dropped: number;
}

export function scoreFormSuggest(
  fixture: FormSuggestFixture,
  result: { fields: SuggestedField[]; dropped: number },
): FormSuggestScore {
  const given = (expected: Expected) =>
    result.fields.some((field) => {
      if (expected.kind === 'card')
        return field.kind === 'card' && field.key === expected.key && matches(expected, field.key, field.value, false);
      if (expected.kind === 'link') return field.kind === 'link' && matches(expected, null, field.url, false);
      return field.kind === 'own' && matches(expected, null, field.value, false);
    });
  const missed = fixture.expect.values.filter((expected) => !given(expected));
  const values = result.fields.map((field) => (field.kind === 'link' ? `${field.label} ${field.url}` : field.value)).join('\n');
  return {
    found: fixture.expect.values.length - missed.length,
    expected: fixture.expect.values.length,
    missed: missed.map((expected) => `${expected.kind === 'card' ? expected.key : expected.kind}: ${expected.value}`),
    forbidden: fixture.expect.forbidden.filter((term) => normal(values).includes(normal(term))),
    proposed: result.fields.length,
    dropped: result.dropped,
  };
}
