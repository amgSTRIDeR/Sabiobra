import { useStored } from '@/hooks/use-stored';
import { ensureProfiles, PROFILES_KEY, type ProfilesIndex } from '@/utils/profiles';

const load = (): Promise<ProfilesIndex | 'unreadable'> => ensureProfiles(browser.storage.local).catch(() => 'unreadable');

/** The profiles and the active one, made on first use (ADR 0011); `undefined` until the first read. */
export function useProfiles(): ProfilesIndex | 'unreadable' | undefined {
  return useStored([PROFILES_KEY], load);
}
