import { useState } from 'react';
import { useProfiles } from '@/hooks/use-profiles';
import { createProfile, deleteProfile, type Profile, ProfileEditError, renameProfile } from '@/utils/profiles';
import { switchPanelProfile } from '@/utils/profile-switch';

/**
 * Profile → Profiles (ADR 0011): each profile keeps its own background, skills, library and form
 * details; the model, theme and allowed sites are shared. A new profile starts empty.
 */
export function ProfilesSettings() {
  const index = useProfiles();
  const [newName, setNewName] = useState('');
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState<Profile | null>(null);
  const [message, setMessage] = useState<{ text: string; alert: boolean } | null>(null);

  if (index === undefined) return <p role="status">Loading your profiles…</p>;
  if (index === 'unreadable') return <p role="alert">Your profiles could not be read. They were left unchanged.</p>;

  // Edits refused by a rule are said to the user; anything else is a fault and stays thrown.
  const attempt = async (action: () => Promise<void>, done: string) => {
    try {
      await action();
      setMessage({ text: done, alert: false });
    } catch (cause) {
      if (!(cause instanceof ProfileEditError)) throw cause;
      setMessage({ text: cause.message, alert: true });
    }
  };

  return (
    <section aria-labelledby="profiles-heading">
      <h2 id="profiles-heading">Profiles</h2>
      <p className="lead">
        Each profile has its own background, skills, library and form details, such as one for job search and one for a game team.
        The model, theme and allowed sites are the same for all.
      </p>
      <ul className="profile-rows">
        {index.profiles.map((profile) => {
          const active = profile.id === index.activeId;
          if (renaming?.id === profile.id) {
            return (
              <li key={profile.id} className="profile-row">
                <input
                  type="text"
                  value={renaming.name}
                  maxLength={40}
                  aria-label="Profile name"
                  onChange={(event) => setRenaming({ id: profile.id, name: event.target.value })}
                />
                <button
                  type="button"
                  className="primary"
                  onClick={() =>
                    void attempt(async () => {
                      await renameProfile(browser.storage.local, profile.id, renaming.name);
                      setRenaming(null);
                    }, 'Renamed.')
                  }
                >
                  Save
                </button>
                <button type="button" className="quiet" onClick={() => setRenaming(null)}>
                  Cancel
                </button>
              </li>
            );
          }
          return (
            <li key={profile.id} className="profile-row">
              <span className="profile-name">
                {profile.name}
                {active && <span className="profile-active"> · active</span>}
              </span>
              {!active && (
                <button
                  type="button"
                  onClick={() => void attempt(() => switchPanelProfile(profile.id), `Switched to "${profile.name}".`)}
                >
                  Switch
                </button>
              )}
              <button type="button" className="quiet" onClick={() => setRenaming({ id: profile.id, name: profile.name })}>
                Rename
              </button>
              {!active && (
                <button type="button" className="quiet" onClick={() => setDeleting(profile)}>
                  Delete
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {deleting && (
        <div className="leave-question" role="alertdialog" aria-label="Delete the profile">
          <p>
            Delete "{deleting.name}" with its background, skills, library and form details? This cannot be undone; export your
            data first to keep a copy.
          </p>
          <button
            type="button"
            className="danger"
            onClick={() =>
              void attempt(async () => {
                await deleteProfile(browser.storage.local, deleting.id);
                setDeleting(null);
              }, 'Deleted.')
            }
          >
            Delete
          </button>{' '}
          <button type="button" className="quiet" onClick={() => setDeleting(null)}>
            Cancel
          </button>
        </div>
      )}
      <div className="actions">
        <input
          type="text"
          value={newName}
          maxLength={40}
          placeholder="Dota 2 event team"
          aria-label="New profile name"
          onChange={(event) => setNewName(event.target.value)}
        />
        <button
          type="button"
          onClick={() =>
            void attempt(async () => {
              await createProfile(browser.storage.local, newName);
              setNewName('');
            }, 'Added. It starts empty; switch to it to fill it in.')
          }
        >
          New profile
        </button>
      </div>
      {message && <p role={message.alert ? 'alert' : 'status'}>{message.text}</p>}
    </section>
  );
}
