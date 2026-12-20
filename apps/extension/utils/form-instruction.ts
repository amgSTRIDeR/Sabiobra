import { MAX_SKILL_INSTRUCTION_LENGTH } from '@sabiobra/contracts';
import { z } from '@sabiobra/contracts/zod';
import { DEFAULT_FORM_INSTRUCTION } from '@sabiobra/text-writer';
import type { SettingsStorage } from './model-setting';

/** The instruction for forms (PROJECT.md §9.1, ADR 0010): how the model answers form questions. */
export const INSTRUCTION_KEY = 'user.formInstruction';

const storedSchema = z.strictObject({ version: z.literal(1), text: z.string().max(MAX_SKILL_INSTRUCTION_LENGTH) });

/** The user's instruction, or the default when there is none: an emptied one goes back to the default. */
export async function loadFormInstruction(storage: SettingsStorage): Promise<string> {
  const parsed = storedSchema.safeParse((await storage.get(INSTRUCTION_KEY))[INSTRUCTION_KEY]);
  // A value it cannot read is the default: the user only has to write the instruction again.
  const text = parsed.success ? parsed.data.text : '';
  return text === '' ? DEFAULT_FORM_INSTRUCTION : text;
}

export async function saveFormInstruction(storage: SettingsStorage, text: string): Promise<void> {
  await storage.set({ [INSTRUCTION_KEY]: storedSchema.parse({ version: 1, text: text.trim() }) });
}
