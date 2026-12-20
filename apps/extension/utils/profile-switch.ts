import { analysisRunner, tabResults } from './analysis-cache';
import { saveCurrentJob } from './current-job';
import { ProfileEditError, switchProfile } from './profiles';

/**
 * Switches the panel to another profile: its data replace the active one's, and what the panel
 * showed for the one before (tab results, the current job) is forgotten. Not while a skill runs.
 */
export async function switchPanelProfile(id: string): Promise<void> {
  if (analysisRunner.current !== null) throw new ProfileEditError('Wait for the skill to finish, or stop it, then switch.');
  await switchProfile(browser.storage.local, id);
  tabResults.forgetAll();
  await saveCurrentJob(browser.storage.session, null);
}
