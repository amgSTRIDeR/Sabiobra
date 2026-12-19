import type { Theme } from '@/utils/theme-setting';
import { GearIcon, ThemeSwitch } from '@/components/brand';
import { Tooltip } from '@/components/Tooltip';

/**
 * On the right the theme switch, then Settings. While settings are shown: Back and their title on
 * the left, the theme switch on the right. Chrome shows the name and the logo above the panel, so
 * the header does not repeat them (docs/design/side-panel.md).
 */
export function Header(props: { theme: Theme; settingsOpen: boolean; onSettings: () => void }) {
  const { theme, settingsOpen, onSettings } = props;
  if (settingsOpen) {
    return (
      <header className="header">
        <div className="header-start">
          <Tooltip text="Back">
            <button type="button" className="icon-button" aria-label="Back" onClick={onSettings}>
              <BackIcon />
            </button>
          </Tooltip>
          <h1 className="header-title">Settings</h1>
        </div>
        <ThemeSwitch theme={theme} />
      </header>
    );
  }
  return (
    <header className="header header-end">
      <div className="header-actions">
        <ThemeSwitch theme={theme} />
        <Tooltip text="Settings">
          <button type="button" className="icon-button" aria-label="Settings" onClick={onSettings}>
            <GearIcon />
          </button>
        </Tooltip>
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
