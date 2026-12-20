import { EMPTY_FORM_CARD, formCardSchema, type FormCard } from '@sabiobra/contracts';
import { z } from '@sabiobra/contracts/zod';
import type { SettingsStorage } from './model-setting';

/**
 * Apart from `user.context`, which every analysis sends to the model: the card is for Autofill and
 * the header of a letter without a PDF sample (PROJECT.md §9.1, §10.3), and is never part of a prompt.
 */
export const CARD_KEY = 'user.formCard';

const storedCardSchema = z.strictObject({ version: z.literal(1), card: formCardSchema });

export type LoadedFormCard = { status: 'loaded'; card: FormCard } | { status: 'unreadable' };

export async function loadFormCard(storage: SettingsStorage): Promise<LoadedFormCard> {
  const stored = (await storage.get(CARD_KEY))[CARD_KEY];
  if (stored === undefined) return { status: 'loaded', card: EMPTY_FORM_CARD };
  const parsed = storedCardSchema.safeParse(stored);
  // The user's own data: report it and leave it as it is.
  return parsed.success ? { status: 'loaded', card: parsed.data.card } : { status: 'unreadable' };
}

export async function saveFormCard(storage: SettingsStorage, card: FormCard): Promise<void> {
  await storage.set({ [CARD_KEY]: storedCardSchema.parse({ version: 1, card }) });
}
