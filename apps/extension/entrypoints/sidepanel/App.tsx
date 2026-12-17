import { useEffect, useRef, useState } from 'react';
import { useSetupStatus } from '@/hooks/use-ready-models';
import { useSavedLibrary } from '@/hooks/use-saved-library';
import { useSavedSkills } from '@/hooks/use-saved-skills';
import { useUserContext } from '@/hooks/use-user-context';
import { PANEL_PORT } from '@/utils/action-icon';
import { tabResults } from '@/utils/analysis-cache';
import type { SettingsTab } from '@/utils/settings-tab';
import type { SetupStatus } from '@/utils/setup-status';
import { useTheme } from '@/components/brand';
import { Tooltip } from '@/components/Tooltip';
import { Header } from './Header';
import { JobAnalysis } from './JobAnalysis';
import './panel.css';
import { Settings } from './settings/Settings';
import { useActionShortcut, usePageAccess, useSelectionHint, type PageAccess } from './use-page-access';

export function App() {
  const setup = useSetupStatus();
  const ready = setup?.ready ? setup : null;
  const access = usePageAccess();
  const noAccess = useNoAccess(access);
  const userContext = useUserContext();
  const skills = useSavedSkills();
  const library = useSavedLibrary();
  const theme = useTheme();
  const tabId = access.status === 'granted' ? access.tabId : null;
  const selected = useSelectionHint(tabId);
  const [view, setView] = useState<'run' | 'settings'>('run');
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('model');
  // Settings load on the first visit and then stay mounted, like the run, so neither loses its state.
  const [settingsVisited, setSettingsVisited] = useState(false);
  const openSettings = (tab?: SettingsTab) => {
    if (tab !== undefined) setSettingsTab(tab);
    setSettingsVisited(true);
    setView('settings');
  };

  // Settings use the quieter tokens of settings.css while they are shown.
  useEffect(() => {
    document.documentElement.dataset.view = view;
  }, [view]);

  // While this port is open the toolbar icon asks for a click on tabs the panel cannot read.
  useEffect(() => {
    const port = browser.runtime.connect({ name: PANEL_PORT });
    return () => port.disconnect();
  }, []);

  // A result belongs to the page it was made from: a tab forgets it when it navigates or closes.
  useEffect(() => {
    const onUpdated = (id: number, changeInfo: { status?: string }) => {
      if (changeInfo.status === 'loading') tabResults.forget(id);
    };
    const onRemoved = (id: number) => tabResults.forget(id);
    browser.tabs.onUpdated.addListener(onUpdated);
    browser.tabs.onRemoved.addListener(onRemoved);
    return () => {
      browser.tabs.onUpdated.removeListener(onUpdated);
      browser.tabs.onRemoved.removeListener(onRemoved);
    };
  }, []);

  return (
    <>
      <Header
        theme={theme}
        settingsOpen={view === 'settings'}
        onSettings={() => (view === 'settings' ? setView('run') : openSettings())}
      />
      <main className="panel-body" hidden={view !== 'run'}>
        <SetupLine setup={setup} onOpen={() => openSettings('model')} />
        {skills === 'unreadable' && <p role="alert">Your saved skills could not be read. Open settings to see them.</p>}
        <AccessStatus key={access.status === 'granted' ? (access.site ?? 'none') : access.status} access={access} />
        {/* Without access there is nothing to run a skill on: only the way to give access shows. */}
        {!noAccess && (
          <JobAnalysis
            // Each tab shows its own result; a skill still running for it is joined again.
            key={tabId ?? 'none'}
            tabId={tabId}
            selected={selected}
            ready={ready}
            userContext={userContext.state.status === 'loaded' ? userContext.state.context : null}
            skills={skills === 'unreadable' ? null : skills}
            library={library === 'unreadable' ? null : library}
            onOpenSettings={openSettings}
          />
        )}
      </main>
      {settingsVisited && (
        <main className="panel-body" hidden={view !== 'settings'}>
          <Settings tab={settingsTab} onTab={setSettingsTab} />
        </main>
      )}
    </>
  );
}

/**
 * Whether the tab cannot be read. While access is checked again (a tab switch or a navigation) the
 * last answer stands, so the skills neither flash on a tab that cannot be read nor blink off on one
 * that can.
 */
function useNoAccess(access: PageAccess): boolean {
  const last = useRef(false);
  if (access.status !== 'checking') last.current = access.status === 'denied';
  return last.current;
}

/** What is still missing before a skill can run, with the way to settings; once ready, Settings sit in the header. */
function SetupLine(props: { setup: SetupStatus | undefined; onOpen: () => void }) {
  const { setup, onOpen } = props;
  if (setup === undefined || setup.ready) return null;
  return (
    <p role="alert">
      {setup.message}{' '}
      <button type="button" onClick={onOpen}>
        Open settings
      </button>
    </p>
  );
}

/**
 * Whether the tab can be read, said in the panel instead of a badge on the icon: the site and its
 * access, with "Always allow" when it is read for this visit only; without access, the icon or its
 * shortcut once (activeTab), so later visits need no click (ADR 0005).
 */
function AccessStatus(props: { access: PageAccess }) {
  const { access } = props;
  const shortcut = useActionShortcut();
  const [refused, setRefused] = useState(false);

  // Checking takes a moment; a line that comes and goes would only flicker.
  if (access.status === 'checking') return null;
  if (access.status === 'denied') {
    return (
      <section className="access-ask" role="status" aria-label="Access to this tab">
        <img className="access-icon" src="/icon/48.png" alt="" width={36} height={36} />
        <div>
          <p className="access-title">
            Click the Sabiobra icon to read this page
            <span className="access-arrow" aria-hidden="true">
              ↗
            </span>
          </p>
          <p className="access-text">
            It is in the toolbar, above this panel
            {shortcut !== null && (
              <>
                {', or press '}
                <kbd>{shortcut}</kbd>
              </>
            )}
            . Chrome pages and the Web Store cannot be read.
          </p>
        </div>
      </section>
    );
  }
  if (access.site === null) {
    return (
      <p className="site-line">
        <span className="site-dot" aria-hidden="true" />
        <span>Can read this tab for this visit.</span>
      </p>
    );
  }

  const site = access.site;
  const host = new URL(site.slice(0, -1)).host;
  if (access.allowed) {
    // The panel follows the removal through permissions.onRemoved; this visit keeps its one-time access.
    const remove = () => void browser.permissions.remove({ origins: [site] });
    return (
      <p className="site-line">
        <span className="site-dot site-dot-on" aria-hidden="true" />
        <span>
          <span className="site-host">{host}</span> · always allowed
        </span>
        <Tooltip text="Later visits will need a click on the icon again.">
          <button type="button" className="site-button site-remove" onClick={remove}>
            Remove
          </button>
        </Tooltip>
      </p>
    );
  }
  const allow = () => {
    // Called straight from the click: Chrome asks only during a user gesture.
    void browser.permissions.request({ origins: [site] }).then((granted) => setRefused(!granted));
  };
  return (
    <p className="site-line">
      <span className="site-dot" aria-hidden="true" />
      <span>
        <span className="site-host">{host}</span> · this visit only
      </span>
      <Tooltip text="Later visits to this site need no click on the icon.">
        <button type="button" className="site-button site-allow" onClick={allow}>
          Always allow
        </button>
      </Tooltip>
      {refused && <span role="status">Not allowed: the icon still works each time.</span>}
    </p>
  );
}
