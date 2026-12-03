import { EMPTY_USER_CONTEXT, userContextSchema, type UserContext } from '@sabiobra/contracts';
import type { SettingsStorage } from './model-setting';

const CONTEXT_KEY = 'user.context';

export type LoadedUserContext = { status: 'loaded'; context: UserContext } | { status: 'unreadable' };

export async function loadUserContext(storage: SettingsStorage): Promise<LoadedUserContext> {
  const stored = (await storage.get(CONTEXT_KEY))[CONTEXT_KEY];
  if (stored === undefined) return { status: 'loaded', context: EMPTY_USER_CONTEXT };
  const parsed = userContextSchema.safeParse(stored);
  // Unlike the model choice, this is the user's own text: report it and leave it as it is.
  return parsed.success ? { status: 'loaded', context: parsed.data } : { status: 'unreadable' };
}

export async function saveUserContext(storage: SettingsStorage, context: UserContext): Promise<void> {
  await storage.set({ [CONTEXT_KEY]: userContextSchema.parse(context) });
}
