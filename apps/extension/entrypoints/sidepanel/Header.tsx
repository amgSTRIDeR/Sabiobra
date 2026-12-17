import type { Theme } from '@/utils/theme-setting';
import { GearIcon, Logo, ThemeSwitch } from '@/components/brand';

/** Logo A, the name, the theme switch and Settings (docs/design/side-panel.md). */
export function Header(props: { theme: Theme }) {
  return (
    <header className="header">
      <h1 className="brand">
        <Logo />
        sabiobra
      </h1>
      <div className="header-actions">
        <ThemeSwitch theme={props.theme} />
        <button
          type="button"
          className="icon-button"
          aria-label="Settings"
          title="Settings"
          onClick={() => void browser.runtime.openOptionsPage()}
        >
          <GearIcon />
        </button>
      </div>
    </header>
  );
}
