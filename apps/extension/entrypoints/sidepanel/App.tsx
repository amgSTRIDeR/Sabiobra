import { useCallback, useEffect, useState } from 'react';
import { useSetupStatus } from '@/hooks/use-ready-models';
import { useSavedLibrary } from '@/hooks/use-saved-library';
import { useSavedSkills } from '@/hooks/use-saved-skills';
import { useUserContext } from '@/hooks/use-user-context';
import { Header, useTheme } from './Header';
import { JobAnalysis } from './JobAnalysis';
import './panel.css';
import { PageReadError, readActivePage, type ActivePage, type ReadScope } from './read-page';
import { useActionShortcut, usePageAccess, type PageAccess } from './use-page-access';
import { usePageChange } from './use-page-change';
import type { SetupStatus } from '@/utils/setup-status';

type ReadState =
  | { status: 'idle' }
  // `previous` is shown again when a selection turns out to be empty.
  | { status: 'reading'; scope: ReadScope; previous: ActivePage | null }
  | { status: 'done'; page: ActivePage }
  | { status: 'error'; message: string };

export function App() {
  const [state, setState] = useState<ReadState>({ status: 'idle' });
  const setup = useSetupStatus();
  const ready = setup?.ready ? setup : null;
  const access = usePageAccess();
  const userContext = useUserContext();
  const skills = useSavedSkills();
  const library = useSavedLibrary();
  const [notice, setNotice] = useState<string | null>(null);
  const theme = useTheme();

  // A capture of a page that is no longer shown is stale; its analysis keeps running in the panel.
  const dropPage = useCallback(() => setState({ status: 'idle' }), []);
  usePageChange(state.status === 'done' ? state.page.target : null, dropPage);

  const readPage = useCallback(async (scope: ReadScope = 'page') => {
    setState((previous) => ({ status: 'reading', scope, previous: previous.status === 'done' ? previous.page : null }));
    try {
      const page = await readActivePage(scope);
      if (scope === 'selection' && page.capture.blocks.length === 0) {
        // Keep what was read before: nothing is lost, and no model has run.
        setState((current) =>
          current.status === 'reading' && current.previous !== null
            ? { status: 'done', page: current.previous }
            : { status: 'idle' },
        );
        setNotice('Nothing is selected on the page. Select the job description with the mouse, then use the selection.');
        return;
      }
      setNotice(null);
      setState({ status: 'done', page });
    } catch (error) {
      if (!(error instanceof PageReadError)) throw error;
      // DevTools of this panel only; nothing is sent anywhere.
      console.error(error);
      setState({ status: 'error', message: error.message });
    }
  }, []);

  // Reading stays in the panel; the model runs only when the user starts it.
  useEffect(() => {
    if (access.status === 'granted' && state.status === 'idle') void readPage();
  }, [access.status, state.status, readPage]);

  const page = state.status === 'done' ? state.page : null;
  return (
    <>
      <Header theme={theme} />
      <main className="panel-body">
        <SetupLine setup={setup} />
        {skills === 'unreadable' && <p role="alert">Your saved skills could not be read. Open settings to see them.</p>}
        <AccessStatus key={access.status === 'granted' ? (access.site ?? 'none') : access.status} access={access} />
        {state.status === 'reading' && (
          <p role="status">{state.scope === 'selection' ? 'Reading the selection…' : 'Reading the page…'}</p>
        )}
        {state.status === 'error' && (
          <button type="button" onClick={() => void readPage()} disabled={access.status !== 'granted'}>
            Re-read page
          </button>
        )}
        {state.status === 'error' && <p role="alert">{state.message}</p>}

        {page !== null && (
          // What the analysis below gets: the whole page or the selected text, shown before any model runs.
          <section aria-label="Text to analyze">
            <h2>{page.capture.title || 'Untitled page'}</h2>
            {page.scope === 'page' ? (
              <p role="status">
                ✓ Read the whole page ({blockCount(page)}
                {page.capture.truncated && ', cut to fit the limit'}). If the job is only part of the page, such as a post in a
                feed or one of several jobs, select it with the mouse and press <strong>Use selection</strong>.
              </p>
            ) : (
              <p role="status">
                ✓ Read the selected text ({blockCount(page)}
                {page.capture.truncated && ', cut to fit the limit'}). Select another part and press{' '}
                <strong>Use selection</strong> again to change it.
              </p>
            )}
            {/* Re-reading also serves pages that change their content without navigating, such as single-page apps. */}
            <button type="button" onClick={() => void readPage('selection')} disabled={access.status !== 'granted'}>
              Use selection
            </button>{' '}
            <button type="button" onClick={() => void readPage('page')} disabled={access.status !== 'granted'}>
              {page.scope === 'selection' ? 'Use whole page' : 'Re-read page'}
            </button>
            {notice !== null && <p role="alert">{notice}</p>}
            <details>
              <summary>{page.scope === 'selection' ? 'Selected text' : 'Captured text'}</summary>
              <ol>
                {page.capture.blocks.map((block) => (
                  <li key={block.id}>
                    <small>
                      {block.id} · {block.kind}
                    </small>{' '}
                    {block.text}
                  </li>
                ))}
              </ol>
            </details>
          </section>
        )}

        {page !== null && (
          <JobAnalysis
            // A new scope is new text to analyze: start from a clean state; a running analysis is joined again.
            key={page.scope}
            page={page}
            ready={ready}
            userContext={userContext.state.status === 'loaded' ? userContext.state.context : null}
            skills={skills === 'unreadable' ? null : skills}
            library={library === 'unreadable' ? null : library}
          />
        )}
      </main>
    </>
  );
}

/** What is still missing before a skill can run, with the way to Options; once ready, Settings sit in the header. */
function SetupLine(props: { setup: SetupStatus | undefined }) {
  const { setup } = props;
  if (setup === undefined || setup.ready) return null;
  return (
    <p role="alert">
      {setup.message}{' '}
      <button type="button" onClick={() => void browser.runtime.openOptionsPage()}>
        Open settings
      </button>
    </p>
  );
}

const blockCount = (page: ActivePage) => `${page.capture.blocks.length} ${page.capture.blocks.length === 1 ? 'block' : 'blocks'}`;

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
