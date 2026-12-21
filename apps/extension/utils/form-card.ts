import { type CardField, cardFieldsSchema, type FormCard, fieldsFromCard, formCardSchema, formValues } from '@sabiobra/contracts';
import { z } from '@sabiobra/contracts/zod';
import type { SettingsStorage } from './model-setting';

/**
 * Apart from `user.context`, which every analysis sends to the model: Autofill data is for Autofill
 * and the header of a letter without a PDF sample (PROJECT.md §9.1, §10.3), and is never part of a prompt.
 */
export const CARD_KEY = 'user.formCard';

const storedSchema = z.union([
  z.strictObject({ version: z.literal(2), fields: cardFieldsSchema }),
  // Saved before the fields (ADR 0011): read as fields, stored as them on the next save.
  z.strictObject({ version: z.literal(1), card: formCardSchema }),
]);

/** The fields as the user keeps them, and the values Autofill and the letter header read from them. */
export type LoadedFormCard = { status: 'loaded'; fields: CardField[]; card: FormCard } | { status: 'unreadable' };

export async function loadFormCard(storage: SettingsStorage): Promise<LoadedFormCard> {
  const stored = (await storage.get(CARD_KEY))[CARD_KEY];
  if (stored === undefined) return { status: 'loaded', fields: [], card: formValues([]) };
  const parsed = storedSchema.safeParse(stored);
  // The user's own data: report it and leave it as it is.
  if (!parsed.success) return { status: 'unreadable' };
  const fields = parsed.data.version === 2 ? parsed.data.fields : fieldsFromCard(parsed.data.card);
  return { status: 'loaded', fields, card: formValues(fields) };
}

export async function saveFormCard(storage: SettingsStorage, fields: readonly CardField[]): Promise<void> {
  await storage.set({ [CARD_KEY]: { version: 2, fields: cardFieldsSchema.parse(fields) } });
}
