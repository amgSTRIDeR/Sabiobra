import { useCallback, useEffect, useState } from 'react';
import { useReadyModels } from '@/hooks/use-ready-models';
import { useUserContext } from '@/hooks/use-user-context';
import { JobAnalysis } from './JobAnalysis';
import { PageReadError, readActivePage, type ActivePage, type ReadScope } from './read-page';
import { usePageAccess, type PageAccess } from './use-page-access';
import { usePageChange } from './use-page-change';

const ACCESS_TEXT: Record<PageAccess, string> = {
  checking: 'This tab: checking access…',
  granted: 'This tab: readable',
  denied: 'No access to this tab — click the Sabiobra icon in the toolbar.',
};

type ReadState =
  | { status: 'idle' }
  // `previous` is shown again when a selection turns out to be empty.
  | { status: 'reading'; scope: ReadScope; previous: ActivePage | null }
  | { status: 'done'; page: ActivePage }
  | { status: 'error'; message: string };

export function App() {
  const [state, setState] = useState<ReadState>({ status: 'idle' });
  const ready = useReadyModels();
  const access = usePageAccess();
  const userContext = useUserContext();
  const [notice, setNotice] = useState<string | null>(null);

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

  // Reading stays in the panel; the model runs only on an explicit "Analyze job".
  useEffect(() => {
    if (access === 'granted' && state.status === 'idle') void readPage();
  }, [access, state.status, readPage]);

  const page = state.status === 'done' ? state.page : null;
  return (
    <main>
      <h1>Sabiobra</h1>
      <SetupStatus ready={ready} />
      <p role="status">{ACCESS_TEXT[access]}</p>
      {state.status === 'reading' && (
        <p role="status">{state.scope === 'selection' ? 'Reading the selection…' : 'Reading the page…'}</p>
      )}
      {state.status === 'error' && (
        <button type="button" onClick={() => void readPage()} disabled={access !== 'granted'}>
          Re-read page
        </button>
      )}
      {state.status === 'error' && <p role="alert">{state.message}</p>}

      {page !== null && (
        // What the analysis below gets: the whole page or the selected text, shown before any model runs.
        <section aria-label="Text to analyze">
          <h2>{page.capture.title || 'Untitled page'}</h2>
          <p>
            {page.scope === 'selection' ? 'Selected text' : 'Whole page'} · Language: {page.capture.language ?? 'not declared'} ·
            Blocks: {page.capture.blocks.length}
            {page.capture.truncated && ' · Truncated to fit the limit'}
          </p>
          {/* Re-reading also serves pages that change their content without navigating, such as single-page apps. */}
          <button type="button" onClick={() => void readPage('selection')} disabled={access !== 'granted'}>
            Use selection
          </button>{' '}
          <button type="button" onClick={() => void readPage('page')} disabled={access !== 'granted'}>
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
          ready={ready ?? null}
          userContext={userContext.state.status === 'loaded' ? userContext.state.context : null}
        />
      )}
    </main>
  );
}

/** What is still missing before a skill can run, with the way to Options, where every setting lives. */
function SetupStatus(props: { ready: ReturnType<typeof useReadyModels> }) {
  const openSettings = () => void browser.runtime.openOptionsPage();
  if (props.ready === undefined) return null;
  return (
    <p role={props.ready === null ? 'alert' : undefined}>
      {props.ready === null
        ? 'Add your Claude API key and choose a model to analyze jobs. '
        : `Model: ${props.ready.models['job-analyzer.extract'].model}. `}
      <button type="button" onClick={openSettings}>
        {props.ready === null ? 'Open settings' : 'Settings'}
      </button>
    </p>
  );
}
