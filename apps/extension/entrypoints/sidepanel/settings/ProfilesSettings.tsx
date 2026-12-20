import { useEffect, useRef, useState } from 'react';
import { useProfiles } from '@/hooks/use-profiles';
import { type BackupSummary, MAX_BACKUP_BYTES } from '@/utils/backup';
import {
  copyProfile,
  exportProfile,
  importProfile,
  PROFILE_PARTS,
  type ProfileFile,
  profileFileName,
  type ProfilePart,
  readProfileFile,
  skillsUsingFiles,
} from '@/utils/profile-copy';
import { createProfile, deleteProfile, loadProfileData, type Profile, ProfileEditError, renameProfile } from '@/utils/profiles';
import { switchPanelProfile } from '@/utils/profile-switch';
import { downloadJson, holds } from './DataSettings';

/**
 * Profile → Profiles (ADR 0011): each profile keeps its own background, skills, library and form
 * details; the model, theme and allowed sites are shared. A new profile starts empty.
 */
export function ProfilesSettings() {
  const index = useProfiles();
  const input = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<{ profile: ProfileFile; summary: BackupSummary } | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState<Profile | null>(null);
  const [message, setMessage] = useState<{ text: string; alert: boolean } | null>(null);

  const pick = async (file: File) => {
    setPending(null);
    if (file.size > MAX_BACKUP_BYTES) {
      setMessage({ text: 'This file is too large to be a Sabiobra profile.', alert: true });
      return;
    }
    const read = await readProfileFile(await file.text());
    if (read.status === 'refused') {
      setMessage({ text: read.message, alert: true });
      return;
    }
    setMessage(null);
    setPending({ profile: read.profile, summary: read.summary });
  };

  const download = async (profile: Profile) => {
    const now = new Date();
    const name = profileFileName(profile.name, now);
    downloadJson(name, await exportProfile(browser.storage.local, profile.id, now));
    setMessage({ text: `Saved ${name}. Your API key is not in it.`, alert: false });
  };

  if (index === undefined) return <p role="status">Loading your profiles…</p>;
  if (index === 'unreadable') return <p role="alert">Your profiles could not be read. They were left unchanged.</p>;

  // Edits refused by a rule are said to the user; anything else is a fault and stays thrown.
  // True when done; false when a rule refused it, which the message says.
  const attempt = async (action: () => Promise<void>, done: string): Promise<boolean> => {
    try {
      setMessage(null);
      await action();
      if (done !== '') setMessage({ text: done, alert: false });
      return true;
    } catch (cause) {
      if (!(cause instanceof ProfileEditError)) throw cause;
      setMessage({ text: cause.message, alert: true });
      return false;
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
              <button type="button" className="quiet" onClick={() => void download(profile)}>
                Export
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
      <NewProfile
        profiles={index.profiles}
        onCreate={(name, from, parts) =>
          attempt(async () => {
            if (from === null) await createProfile(browser.storage.local, name);
            else await copyProfile(browser.storage.local, from, name, parts);
          }, `Added "${name.trim()}". Switch to it to use it.`)
        }
      />
      <div className="actions">
        <button type="button" onClick={() => input.current?.click()}>
          Import a profile
        </button>
        <input
          ref={input}
          type="file"
          hidden
          accept="application/json,.json"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void pick(file);
          }}
        />
      </div>
      {pending !== null && (
        <div className="leave-question" role="alertdialog" aria-label="Add the profile">
          <span>
            Add the profile "{pending.profile.name}" of {new Date(pending.profile.exportedAt).toLocaleDateString()}? It holds{' '}
            {holds(pending.summary)}. Your profiles stay as they are.
          </span>
          <button
            type="button"
            className="primary"
            onClick={() =>
              void attempt(async () => {
                const added = await importProfile(browser.storage.local, pending.profile);
                setPending(null);
                setMessage({ text: `Added "${added.name}". Switch to it to use it.`, alert: false });
              }, '')
            }
          >
            Add
          </button>
          <button type="button" className="quiet" onClick={() => setPending(null)}>
            Cancel
          </button>
        </div>
      )}
      {message && <p role={message.alert ? 'alert' : 'status'}>{message.text}</p>}
    </section>
  );
}

const ALL_PARTS = Object.keys(PROFILE_PARTS) as ProfilePart[];

/**
 * A new profile (ADR 0011): empty, or a copy of the parts the user ticks from another profile. Copied
 * skills that start from library files, without the library, are named before the copy is made.
 */
function NewProfile(props: {
  profiles: Profile[];
  onCreate: (name: string, from: string | null, parts: ProfilePart[]) => Promise<boolean>;
}) {
  const { profiles, onCreate } = props;
  const [name, setName] = useState('');
  const [from, setFrom] = useState<string | null>(null);
  const [parts, setParts] = useState<ProfilePart[]>(ALL_PARTS);
  const [usingFiles, setUsingFiles] = useState<string[]>([]);

  // Which skills of the source start from files: shown when skills are ticked without the library.
  useEffect(() => {
    setUsingFiles([]);
    if (from === null) return;
    let current = true;
    void loadProfileData(browser.storage.local, from)
      .then(skillsUsingFiles)
      .then((names) => {
        if (current) setUsingFiles(names);
      });
    return () => {
      current = false;
    };
  }, [from]);

  const missingFiles = from !== null && parts.includes('skills') && !parts.includes('library') ? usingFiles : [];

  return (
    <fieldset>
      <legend>New profile</legend>
      <div className="actions">
        <input
          type="text"
          value={name}
          maxLength={40}
          placeholder="Dota 2 event team"
          aria-label="New profile name"
          onChange={(event) => setName(event.target.value)}
        />
        <select
          aria-label="Start from"
          value={from ?? ''}
          onChange={(event) => setFrom(event.target.value === '' ? null : event.target.value)}
        >
          <option value="">Empty</option>
          {profiles.map((profile) => (
            <option key={profile.id} value={profile.id}>
              Copy of {profile.name}
            </option>
          ))}
        </select>
      </div>
      {from !== null && (
        <div className="profile-parts">
          {ALL_PARTS.map((part) => (
            <label key={part}>
              <input
                type="checkbox"
                checked={parts.includes(part)}
                onChange={(event) =>
                  setParts((current) =>
                    event.target.checked
                      ? ALL_PARTS.filter((p) => p === part || current.includes(p))
                      : current.filter((p) => p !== part),
                  )
                }
              />{' '}
              {PROFILE_PARTS[part].label}
            </label>
          ))}
        </div>
      )}
      {missingFiles.length > 0 && (
        <p className="note">
          {missingFiles.join(', ')} {missingFiles.length === 1 ? 'starts' : 'start'} from library files; without the library{' '}
          {missingFiles.length === 1 ? 'it shows' : 'they show'} a missing file.
        </p>
      )}
      <div className="actions">
        <button
          type="button"
          disabled={from !== null && parts.length === 0}
          onClick={() =>
            void onCreate(name, from, parts).then((done) => {
              if (!done) return;
              setName('');
              setFrom(null);
              setParts(ALL_PARTS);
            })
          }
        >
          {from === null ? 'Add empty profile' : 'Add copy'}
        </button>
      </div>
    </fieldset>
  );
}
