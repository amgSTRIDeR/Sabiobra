import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useProfiles } from '@/hooks/use-profiles';
import { useSetupStatus } from '@/hooks/use-ready-models';
import { useSavedLibrary } from '@/hooks/use-saved-library';
import { useSavedSkills } from '@/hooks/use-saved-skills';
import { useUserContext } from '@/hooks/use-user-context';
import { accessView } from '@/utils/access-view';
import { PANEL_PORT } from '@/utils/action-icon';
import { analysisRunner, tabResults } from '@/utils/analysis-cache';
import { APP_TABS, type PanelView, tabOf } from '@/utils/panel-view';
import type { SetupStatus } from '@/utils/setup-status';
import { useTheme } from '@/components/brand';
import { Tooltip } from '@/components/Tooltip';
import { Header, ProfileLine, ScopeLine } from './Header';
import { JobAnalysis } from './JobAnalysis';
import './panel.css';
import { Pages } from './settings/Pages';
import { ToolbarHint, useIconOnToolbar } from './ToolbarHint';
import { useActionShortcut, usePageAccess, useSelectionHint, type PageAccess } from './use-page-access';

export function App() {
  const setup = useSetupStatus();
  const ready = setup?.ready ? setup : null;
  const access = usePageAccess();
  const accessShown = useAccessView(access);
  const userContext = useUserContext();
  const skills = useSavedSkills();
  const library = useSavedLibrary();
  const theme = useTheme();
  const profiles = useProfiles();
  const running = useSyncExternalStore(subscribeRunner, currentRun);
  // Everything the panel shows belongs to the active profile: a switch starts its screens afresh.
  const profileId = profiles === undefined || profiles === 'unreadable' ? 'none' : profiles.activeId;
  const tabId = access.status === 'granted' ? access.tabId : null;
  const selected = useSelectionHint(tabId);
  const [view, setView] = useState<PanelView>('run');
  // The pages load on the first visit and then stay mounted, like the run, so none loses its state.
  const [pagesVisited, setPagesVisited] = useState(false);
  // The skill to open from Run, or null for a new one; `at` makes the same skill open again on a later click.
  const [skillFocus, setSkillFocus] = useState<{ id: string | null; at: number } | null>(null);
  const open = (next: PanelView, skillId?: string | null) => {
    if (skillId !== undefined) setSkillFocus({ id: skillId, at: Date.now() });
    if (next !== 'run') setPagesVisited(true);
    setView(next);
  };

  // Everything but the run uses the quieter tokens of settings.css: its forms are read longer.
  useEffect(() => {
    document.documentElement.dataset.view = view === 'run' ? 'run' : 'settings';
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
      <Header>
        {profiles !== undefined && profiles !== 'unreadable' && (
          <ProfileLine index={profiles} canSwitch={running === null} onManage={() => open('profile')} />
        )}
        {accessShown === 'skills' && access.status === 'granted' && (
          <>
            <ScopeLine selected={selected} />
            <SiteLine key={access.site ?? 'none'} access={access} />
          </>
        )}
      </Header>
      {profiles === 'unreadable' && <p role="alert">Your profiles could not be read. They were left unchanged.</p>}
      <AppTabs view={view} onOpen={open} />
      <main className="panel-body" id="page-run" role="tabpanel" aria-labelledby="app-tab-run" hidden={view !== 'run'}>
        <SetupLine setup={setup} onOpen={() => open('settings')} />
        {skills === 'unreadable' && <p role="alert">Your saved skills could not be read. They were left unchanged.</p>}
        {accessShown === 'ask' && <AccessAsk />}
        {/* Without access there is nothing to run a skill on: only the way to give access shows. */}
        {accessShown === 'wait' && <AccessWait />}
        {accessShown === 'skills' && (
          <JobAnalysis
            // Each tab shows its own result; a skill still running for it is joined again.
            key={`${profileId}:${tabId ?? 'none'}`}
            tabId={tabId}
            ready={ready}
            userContext={userContext.state.status === 'loaded' ? userContext.state.context : null}
            skills={skills === 'unreadable' ? null : skills}
            library={library === 'unreadable' ? null : library}
            onOpen={open}
          />
        )}
      </main>
      {pagesVisited && (
        <main className="panel-body" hidden={view === 'run'}>
          <Pages
            key={profileId}
            view={view}
            skillFocus={skillFocus}
            theme={theme.choice}
            onCloseSkill={() => open('run')}
            onOpen={open}
          />
        </main>
      )}
    </>
  );
}

const subscribeRunner = (listener: () => void) => analysisRunner.subscribe(listener);
const currentRun = () => analysisRunner.current;

/** The panel's tabs under the header (canvas page "Workspace"); a skill's screen keeps Run selected. */
function AppTabs(props: { view: PanelView; onOpen: (view: PanelView) => void }) {
  const { onOpen } = props;
  const view = tabOf(props.view);
  return (
    <div className="app-tabs" role="tablist" aria-label="Sabiobra">
      {APP_TABS.map(({ id, label }) => (
        <button
          key={id}
          type="button"
          role="tab"
          id={`app-tab-${id}`}
          aria-selected={view === id}
          aria-controls={`page-${id}`}
          className="app-tab"
          onClick={() => onOpen(id)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/**
 * While the access of a new tab or page is checked: the outline of the skills zone, shimmering, so
 * the panel shows it is busy and nothing moves when the skills come. It shows only after a moment,
 * so a quick check does not flash it.
 */
function AccessWait() {
  return (
    <section className="skills skills-wait" aria-busy="true" aria-label="Checking access to this tab">
      <span className="wait-bar wait-label" />
      <div className="wait-row">
        <span className="wait-bar wait-skill" />
        <span className="wait-bar wait-skill wait-skill-short" />
      </div>
      <span className="wait-bar wait-line" />
    </section>
  );
}

/** What the panel shows for the tab's access, remembering whether each tab seen could be read. */
function useAccessView(access: PageAccess): ReturnType<typeof accessView> {
  const known = useRef(new Map<number, boolean>());
  if (access.status !== 'checking' && access.tabId !== null) known.current.set(access.tabId, access.status === 'granted');
  return accessView(access, known.current);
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
/** Without access: the way to give it, with Chrome's toolbar drawn. */
function AccessAsk() {
  const shortcut = useActionShortcut();
  const onToolbar = useIconOnToolbar();
  return (
    <section className="access-ask" role="status" aria-label="Access to this tab">
      {/* Until Chrome says, the pinned icon is drawn: most people who opened the panel see it. */}
      <ToolbarHint pinned={onToolbar !== false} />
      <p className="access-title">Click the Sabiobra icon to read this page</p>
      {onToolbar === false ? (
        <p className="access-text">
          Not in the toolbar? Open the puzzle menu and click Sabiobra
          {shortcut !== null && (
            <>
              {', or press '}
              <kbd>{shortcut}</kbd>
            </>
          )}
          . Pin it there to keep it one click away. Chrome pages and the Web Store cannot be read.
        </p>
      ) : (
        <p className="access-text">
          In Chrome's toolbar, above this panel
          {shortcut !== null && (
            <>
              {', or press '}
              <kbd>{shortcut}</kbd>
            </>
          )}
          . Chrome pages and the Web Store cannot be read.
        </p>
      )}
    </section>
  );
}

/** In the header: whether the site is always allowed, with the way to change it. */
function SiteLine(props: { access: Extract<PageAccess, { status: 'granted' }> }) {
  const { access } = props;
  const [refused, setRefused] = useState(false);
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
  if (access.everywhere) {
    return (
      <p className="site-line">
        <span className="site-dot site-dot-on" aria-hidden="true" />
        <span>
          <span className="site-host">{host}</span> · all sites allowed
        </span>
      </p>
    );
  }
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
