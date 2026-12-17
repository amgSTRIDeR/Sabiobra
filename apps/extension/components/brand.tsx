import { useEffect } from 'react';
import { useStored } from '@/hooks/use-stored';
import { loadTheme, saveTheme, THEME_KEY, type Theme } from '@/utils/theme-setting';
import '@/assets/theme.css';

const loadSavedTheme = () => loadTheme(browser.storage.local);

/** The saved theme, applied to the whole page; Graphite while it is read. Shared by the run and the settings in the panel. */
export function useTheme(): Theme {
  const theme = useStored([THEME_KEY], loadSavedTheme) ?? 'graphite';
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  return theme;
}

/** The sun on Graphite, the moon on Day; the choice is saved and shows in every open page of the extension. */
export function ThemeSwitch(props: { theme: Theme }) {
  const dark = props.theme === 'graphite';
  const label = dark ? 'Light theme' : 'Dark theme';
  return (
    <button
      type="button"
      className="icon-button"
      aria-label={label}
      title={label}
      onClick={() => void saveTheme(browser.storage.local, dark ? 'day' : 'graphite')}
    >
      {dark ? <SunIcon /> : <MoonIcon />}
    </button>
  );
}

/** A zorzal on a lime square, the same in both themes. */
export function Logo() {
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

/*
 * The theme icons are solid shapes with round ends, like the zorzal of the logo: a sun of a disc and
 * short rays, a moon as a crescent with one star.
 */
function SunIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="4.5" fill="currentColor" />
      <path
        d="M12 2.5v1.8M12 19.7v1.8M2.5 12h1.8M19.7 12h1.8M5.3 5.3l1.3 1.3M17.4 17.4l1.3 1.3M5.3 18.7l1.3-1.3M17.4 6.6l1.3-1.3"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M14.5 3.2A8.8 8.8 0 1 0 20.8 15a7 7 0 0 1-6.3-11.8z" fill="currentColor" />
      <circle cx="18.6" cy="5.6" r="1.3" fill="currentColor" />
    </svg>
  );
}

export function GearIcon() {
  return (
    <svg {...iconProps} aria-hidden="true">
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}
