import type { Theme } from '@/utils/theme-setting';
import { GearIcon, ThemeSwitch } from '@/components/brand';
import { Tooltip } from '@/components/Tooltip';

/**
 * Settings on the left, which turns into Back while settings are shown, then the theme switch; the
 * title of the settings on the right. Chrome shows the name and the logo above the panel, so the
 * header does not repeat them (docs/design/side-panel.md).
 */
export function Header(props: { theme: Theme; settingsOpen: boolean; onSettings: () => void }) {
  const label = props.settingsOpen ? 'Back to skills' : 'Settings';
  return (
    <header className="header">
      <div className="header-actions">
        <Tooltip text={label}>
          <button type="button" className="icon-button" aria-label={label} onClick={props.onSettings}>
            {props.settingsOpen ? <BackIcon /> : <GearIcon />}
          </button>
        </Tooltip>
        <ThemeSwitch theme={props.theme} />
      </div>
      {props.settingsOpen && <h1 className="header-title">Settings</h1>}
    </header>
  );
}

function BackIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M19 12H5M12 19l-7-7 7-7" />
    </svg>
  );
}
