import { type ReactNode, useState } from 'react';
import { switchPanelProfile } from '@/utils/profile-switch';
import { ProfileEditError, type ProfilesIndex } from '@/utils/profiles';

/**
 * The panel's header, the same on every tab: what the panel may read on this tab and what a skill
 * will read there. Chrome shows the name and the logo above the panel, so the header does not
 * repeat them (docs/design/side-panel.md).
 */
export function Header(props: { children: ReactNode }) {
  return <header className="header">{props.children}</header>;
}

const HINTS = {
  page: 'select text to narrow it',
  selection: 'clear it to use the whole page',
} as const;

/** What a skill will read: a sentence, not a control, since the selection on the page decides it. */
export function ScopeLine(props: { selected: boolean }) {
  const { selected } = props;
  return (
    <p className="scope-line" role="status">
      Runs on{' '}
      <strong className={selected ? 'scope-value scope-selected' : 'scope-value'}>
        {selected ? 'the selected text' : 'the whole page'}
      </strong>
      <span className="scope-hint">· {selected ? HINTS.selection : HINTS.page}</span>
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
    <p className="scope-line profile-line">
      Profile{' '}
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
    </p>
  );
}

const MANAGE = 'manage';
