import { analysisRunner, tabResults } from './analysis-cache';
import { ProfileEditError, switchProfile } from './profiles';

/**
 * Switches the panel to another profile: its data replace the active one's, its last context among
 * them, and the tab results shown for the one before are forgotten. Not while a skill runs.
 */
export async function switchPanelProfile(id: string): Promise<void> {
  if (analysisRunner.current !== null) throw new ProfileEditError('Wait for the skill to finish, or stop it, then switch.');
  await switchProfile(browser.storage.local, id);
  tabResults.forgetAll();
}
