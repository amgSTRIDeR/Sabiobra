import { useCallback, useEffect, useState } from 'react';
import { JobAnalysis } from './JobAnalysis';
import { PageReadError, readActivePage, type ActivePage } from './read-page';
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
  | { status: 'reading' }
  | { status: 'done'; page: ActivePage }
  | { status: 'error'; message: string };

export function App() {
  const [state, setState] = useState<ReadState>({ status: 'idle' });
  const [model, setModel] = useState<string | null>(null);
  const access = usePageAccess();
  const userContext = useUserContext();
  const defaultRunInstruction =
    userContext.state.status === 'loaded' ? userContext.state.context.defaultRunInstruction : '';

  // A capture of a page that is no longer shown is stale; dropping it also cancels its analysis.
  const dropPage = useCallback(() => setState({ status: 'idle' }), []);
  usePageChange(state.status === 'done' ? state.page.target : null, dropPage);

  const readPage = useCallback(async () => {
    setState({ status: 'reading' });
    try {
      setState({ status: 'done', page: await readActivePage() });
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

  return (
    <main>
      <h1>Sabiobra</h1>
      <RuntimeStatus onModelReady={setModel} />
      <UserContextPanel state={userContext.state} onSave={userContext.save} />
      <p role="status">{ACCESS_TEXT[access]}</p>
      {state.status === 'reading' && <p role="status">Reading the page…</p>}
      {(state.status === 'done' || state.status === 'error') && (
        // For pages that change their content without navigating, such as single-page apps.
        <button type="button" onClick={() => void readPage()} disabled={access !== 'granted'}>
          Re-read page
        </button>
      )}

      {state.status === 'error' && <p role="alert">{state.message}</p>}

      {state.status === 'done' && (
        <JobAnalysis page={state.page} model={model} defaultRunInstruction={defaultRunInstruction} />
      )}

      {state.status === 'done' && (
        <section aria-label="Captured text">
          <h2>{state.page.capture.title || 'Untitled page'}</h2>
          <p>
            Language: {state.page.capture.language ?? 'not declared'} · Blocks: {state.page.capture.blocks.length}
            {state.page.capture.truncated && ' · Truncated to fit the limit'}
          </p>
          <details>
            <summary>Captured text</summary>
            <ol>
              {state.page.capture.blocks.map((block) => (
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
    </main>
  );
}
