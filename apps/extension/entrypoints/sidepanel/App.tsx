import { useCallback, useEffect, useState } from 'react';
import type { ModelInfo } from '@sabiobra/contracts';
import { JobAnalysis } from './JobAnalysis';
import { ModelsPanel, type ReadyModels } from './ModelsPanel';
import { PageReadError, readActivePage, type ActivePage, type ReadScope } from './read-page';
import { RuntimeStatus } from './RuntimeStatus';
import { UserContextPanel } from './UserContextPanel';
import { usePageAccess, type PageAccess } from './use-page-access';
import { usePageChange } from './use-page-change';
import { useUserContext } from './use-user-context';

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
  const [localModels, setLocalModels] = useState<ModelInfo[] | null>(null);
  const [ready, setReady] = useState<ReadyModels | null>(null);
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
          current.status === 'reading' && current.previous !== null ? { status: 'done', page: current.previous } : { status: 'idle' },
        );
        setNotice('Nothing is selected on the page. Select the job description with the mouse, then use the selection.');
        return;
      }
      setNotice(null);
      setState({ status: 'done', page });
    } catch (error) {
      if (!(error instanceof PageReadError)) throw error;
      // Local DevTools only; nothing leaves the machine.
      console.error(error);
      setState({ status: 'error', message: error.message });
    }
  }, []);

  // Reading stays local to the panel; the model runs only on an explicit "Analyze job".
  useEffect(() => {
    if (access === 'granted' && state.status === 'idle') void readPage();
  }, [access, state.status, readPage]);

  const page = state.status === 'done' ? state.page : null;
  return (
    <main>
      <h1>Sabiobra</h1>
      <button type="button" onClick={() => void browser.runtime.openOptionsPage()}>
        CVs &amp; instructions
      </button>
      <RuntimeStatus onLocalModels={setLocalModels} />
      <ModelsPanel localModels={localModels} onReady={setReady} />
      <UserContextPanel state={userContext.state} onSave={userContext.save} />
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
            {page.scope === 'selection' ? 'Selected text' : 'Whole page'} · Language:{' '}
            {page.capture.language ?? 'not declared'} · Blocks: {page.capture.blocks.length}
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
          ready={ready}
          userContext={userContext.state.status === 'loaded' ? userContext.state.context : null}
        />
      )}
    </main>
  );
}
