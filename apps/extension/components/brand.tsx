import { useEffect, useSyncExternalStore } from 'react';
import { useStored } from '@/hooks/use-stored';
import { appliedTheme, loadTheme, saveTheme, THEME_KEY, type Theme, type ThemeChoice } from '@/utils/theme-setting';
import '@/assets/theme.css';

const loadSavedTheme = () => loadTheme(browser.storage.local);

const DARK_QUERY = '(prefers-color-scheme: dark)';
const subscribeToSystem = (listener: () => void) => {
  const query = window.matchMedia(DARK_QUERY);
  query.addEventListener('change', listener);
  return () => query.removeEventListener('change', listener);
};
const systemDark = () => window.matchMedia(DARK_QUERY).matches;

/**
 * The saved theme choice and the theme applied to the whole page; "system" follows the system's
 * colours as they change. Shared by the run and the settings in the panel.
 */
export function useTheme(): { choice: ThemeChoice; theme: Theme } {
  const choice = useStored([THEME_KEY], loadSavedTheme) ?? 'system';
  const dark = useSyncExternalStore(subscribeToSystem, systemDark);
  const theme = appliedTheme(choice, dark);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  return { choice, theme };
}

const THEME_TEXT: Record<ThemeChoice, string> = { system: 'System', graphite: 'Dark', day: 'Light' };

/** Settings → Theme: three choices in a row; the choice is saved and shows in every open page of the extension. */
export function ThemeChoices(props: { choice: ThemeChoice }) {
  return (
    <section aria-labelledby="theme-heading">
      <h2 id="theme-heading">Theme</h2>
      <fieldset className="theme-choices">
        <legend className="visually-hidden">Theme</legend>
        {(['system', 'graphite', 'day'] as const).map((choice) => (
          <label key={choice} className="theme-choice">
            <input
              type="radio"
              name="theme"
              checked={props.choice === choice}
              onChange={() => void saveTheme(browser.storage.local, choice)}
            />
            {choice === 'system' ? <SystemIcon /> : choice === 'graphite' ? <MoonIcon /> : <SunIcon />}
            {THEME_TEXT[choice]}
          </label>
        ))}
      </fieldset>
      <p className="lead">System follows the colours of your computer, light by day and dark by night if it switches.</p>
    </section>
  );
}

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

/** A screen half light, half dark: the system decides. */
function SystemIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <rect x="3" y="4.5" width="18" height="12.5" rx="2" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M12 6.5h7v8.5h-7z" fill="currentColor" />
      <path d="M8.5 20.5h7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
