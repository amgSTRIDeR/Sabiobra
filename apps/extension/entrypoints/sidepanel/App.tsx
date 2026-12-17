import { useEffect, useState } from 'react';
import { useSetupStatus } from '@/hooks/use-ready-models';
import { useSavedLibrary } from '@/hooks/use-saved-library';
import { useSavedSkills } from '@/hooks/use-saved-skills';
import { useUserContext } from '@/hooks/use-user-context';
import { tabResults } from '@/utils/analysis-cache';
import type { SettingsTab } from '@/utils/settings-tab';
import type { SetupStatus } from '@/utils/setup-status';
import { useTheme } from '@/components/brand';
import { Header } from './Header';
import { JobAnalysis } from './JobAnalysis';
import './panel.css';
import { Settings } from './settings/Settings';
import { useActionShortcut, usePageAccess, useSelectionHint, type PageAccess } from './use-page-access';

export function App() {
  const setup = useSetupStatus();
  const ready = setup?.ready ? setup : null;
  const access = usePageAccess();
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
      </main>
      {settingsVisited && (
        <main className="panel-body" hidden={view !== 'settings'}>
          <Settings tab={settingsTab} onTab={setSettingsTab} />
        </main>
      )}
    </>
  );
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
 * Whether the tab can be read, and how to make it so: the icon or its shortcut once (activeTab),
 * then "Always allow" for the site, so later visits need no click (ADR 0005).
 */
function AccessStatus(props: { access: PageAccess }) {
  const { access } = props;
  const shortcut = useActionShortcut();
  const [refused, setRefused] = useState(false);

  if (access.status === 'checking') return <p role="status">Checking access to this tab…</p>;
  if (access.status === 'denied') {
    return (
      <p role="alert">
        Sabiobra cannot read this tab yet. Click the Sabiobra icon in the toolbar
        {shortcut !== null && (
          <>
            {' '}
            or press <kbd>{shortcut}</kbd>
          </>
        )}
        . Chrome pages and the Web Store cannot be read.
      </p>
    );
  }
  if (access.site === null || access.allowed) return null;

  const site = access.site;
  const host = new URL(site.slice(0, -1)).host;
  const allow = () => {
    // Called straight from the click: Chrome asks only during a user gesture.
    void browser.permissions.request({ origins: [site] }).then((granted) => setRefused(!granted));
  };
  return (
    <p>
      Read with a one-time permission.{' '}
      <button type="button" onClick={allow}>
        Always allow on {host}
      </button>{' '}
      <small>so later visits need no click; revoke it in settings.</small>
      {refused && <small role="status"> Not allowed; the icon still works each time.</small>}
    </p>
  );
}
