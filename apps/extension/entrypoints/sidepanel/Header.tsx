import { type ReactNode, useState } from 'react';
import { switchPanelProfile } from '@/utils/profile-switch';
import { ProfileEditError, type ProfilesIndex } from '@/utils/profiles';

/**
 * The panel's header, the same on every tab: the active profile, set apart (asked 2026-12-25).
 * What a skill reads and the tab's access moved to the status line at the bottom of Run. Chrome
 * shows the name and the logo above the panel, so the header does not repeat them.
 */
export function Header(props: { children: ReactNode }) {
  return <header className="header">{props.children}</header>;
}

const HINTS = {
  page: 'select text to narrow it',
  selection: 'clear it to use the whole page',
} as const;

/**
 * What a skill will read, in the status line: a sentence, not a control, since the selection on the
 * page decides it; the hint shows on hover. The selection stands out, as it narrows what is read.
 */
export function ScopeLine(props: { selected: boolean }) {
  const { selected } = props;
  return (
    <p className="scope-line" role="status" title={selected ? HINTS.selection : HINTS.page}>
      Runs on{' '}
      <strong className={selected ? 'scope-value scope-selected' : 'scope-value'}>
        {selected ? 'the selected text' : 'the whole page'}
      </strong>
    </p>
  );
}

/**
 * The active profile, switched here (ADR 0011): each profile has its own background, skills,
 * library and form details. "Manage profiles…" opens the Profile tab.
 */
export function ProfileLine(props: {
  index: ProfilesIndex;
  /** False while a skill runs: a switch would change what it reads. */
  canSwitch: boolean;
  onManage: () => void;
}) {
  const { index, canSwitch, onManage } = props;
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="profile-bar">
      <span className="profile-tile" aria-hidden="true">
        <ProfileIcon />
      </span>
      <span className="profile-label">Profile</span>
      <select
        className="profile-select"
        aria-label="Profile"
        value={index.activeId}
        disabled={!canSwitch}
        title={canSwitch ? 'Switch to another profile' : 'Wait for the skill to finish, or stop it, then switch.'}
        onChange={(event) => {
          const value = event.target.value;
          if (value === MANAGE) {
            onManage();
            return;
          }
          setError(null);
          switchPanelProfile(value).catch((cause: unknown) => {
            if (!(cause instanceof ProfileEditError)) throw cause;
            setError(cause.message);
          });
        }}
      >
        {index.profiles.map((profile) => (
          <option key={profile.id} value={profile.id}>
            {profile.name}
          </option>
        ))}
        <option value={MANAGE}>Manage profiles…</option>
      </select>
      {error && <span role="alert">{error}</span>}
    </div>
  );
}

function ProfileIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21c0-4 4-6 8-6s8 2 8 6" />
    </svg>
  );
}

const MANAGE = 'manage';
