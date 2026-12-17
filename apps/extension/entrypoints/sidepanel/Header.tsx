import { useEffect } from 'react';
import { useStored } from '@/hooks/use-stored';
import { loadTheme, saveTheme, THEME_KEY, type Theme } from '@/utils/theme-setting';

const loadSavedTheme = () => loadTheme(browser.storage.local);

/** The saved theme, applied to the whole panel; Graphite while it is read. */
export function useTheme(): Theme {
  const theme = useStored([THEME_KEY], loadSavedTheme) ?? 'graphite';
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  return theme;
}

/** Logo A, the name, the theme switch and Settings (docs/design/side-panel.md). */
export function Header(props: { theme: Theme }) {
  const dark = props.theme === 'graphite';
  const switchLabel = dark ? 'Light theme' : 'Dark theme';
  return (
    <header className="header">
      <h1 className="brand">
        <Logo />
        sabiobra
      </h1>
      <div className="header-actions">
        <button
          type="button"
          className="icon-button"
          aria-label={switchLabel}
          title={switchLabel}
          onClick={() => void saveTheme(browser.storage.local, dark ? 'day' : 'graphite')}
        >
          {dark ? <SunIcon /> : <MoonIcon />}
        </button>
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

/** A zorzal on a lime square, the same in both themes. */
function Logo() {
  return (
    <svg width="28" height="28" viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#C8F560" />
      <path
        d="M6.5 22.5c0-6.4 4.7-11.5 10.8-11.5 3.4 0 6.2 2 7.4 5l3.3 1.3-3.3 1.3c-1 3.9-4.6 6.9-9 6.9H9a2.5 2.5 0 0 1-2.5-3z"
        fill="#17191C"
      />
      <circle cx="20.4" cy="15.6" r="1.4" fill="#C8F560" />
    </svg>
  );
}

const iconProps = {
  width: 20,
  height: 20,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

function SunIcon() {
  return (
    <svg {...iconProps} aria-hidden="true">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg {...iconProps} aria-hidden="true">
      <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />
    </svg>
  );
}

function GearIcon() {
  return (
    <svg {...iconProps} aria-hidden="true">
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}
