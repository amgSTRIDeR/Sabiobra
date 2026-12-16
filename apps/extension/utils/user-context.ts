import { criterionSchema, EMPTY_USER_CONTEXT, userContextSchema, type UserContext } from '@sabiobra/contracts';
import { z } from '@sabiobra/contracts/zod';
import type { SettingsStorage } from './model-setting';

export const CONTEXT_KEY = 'user.context';

/** Version 1 also held a default run instruction; skill instructions replace it (ADR 0004). */
const contextV1Schema = z.strictObject({
  version: z.literal(1),
  aboutMe: z.string().max(4_000),
  criteria: z.array(criterionSchema).max(20),
  defaultRunInstruction: z.string(),
});

export type LoadedUserContext = { status: 'loaded'; context: UserContext } | { status: 'unreadable' };

export async function loadUserContext(storage: SettingsStorage): Promise<LoadedUserContext> {
  const stored = (await storage.get(CONTEXT_KEY))[CONTEXT_KEY];
  if (stored === undefined) return { status: 'loaded', context: EMPTY_USER_CONTEXT };
  const v1 = contextV1Schema.safeParse(stored);
  const current = v1.success ? { version: 2, aboutMe: v1.data.aboutMe, criteria: v1.data.criteria } : stored;
  const parsed = userContextSchema.safeParse(current);
  // Unlike the model choice, this is the user's own text: report it and leave it as it is.
  return parsed.success ? { status: 'loaded', context: parsed.data } : { status: 'unreadable' };
}

export async function saveUserContext(storage: SettingsStorage, context: UserContext): Promise<void> {
  await storage.set({ [CONTEXT_KEY]: userContextSchema.parse(context) });
}
