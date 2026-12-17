import type { Theme } from '@/utils/theme-setting';
import { GearIcon, Logo, ThemeSwitch } from '@/components/brand';

/** Logo A, the name, the theme switch and Settings, which turns into Back while settings are shown (docs/design/side-panel.md). */
export function Header(props: { theme: Theme; settingsOpen: boolean; onSettings: () => void }) {
  const label = props.settingsOpen ? 'Back to skills' : 'Settings';
  return (
    <header className="header">
      <h1 className="brand">
        <Logo />
        sabiobra
        {props.settingsOpen && <span className="brand-page">settings</span>}
      </h1>
      <div className="header-actions">
        <ThemeSwitch theme={props.theme} />
        <button type="button" className="icon-button" aria-label={label} title={label} onClick={props.onSettings}>
          {props.settingsOpen ? <BackIcon /> : <GearIcon />}
        </button>
      </div>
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
