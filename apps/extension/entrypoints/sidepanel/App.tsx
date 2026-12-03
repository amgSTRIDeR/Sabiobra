import { useCallback, useState } from 'react';
import { JobAnalysis } from './JobAnalysis';
import { PageReadError, readActivePage, type ActivePage } from './read-page';
import { RuntimeStatus } from './RuntimeStatus';
import { usePageAccess, type PageAccess } from './use-page-access';
import { usePageChange } from './use-page-change';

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

  // A capture of a page that is no longer shown is stale; dropping it also cancels its analysis.
  const dropPage = useCallback(() => setState({ status: 'idle' }), []);
  usePageChange(state.status === 'done' ? state.page.target : null, dropPage);

  const readPage = async () => {
    setState({ status: 'reading' });
    try {
      setState({ status: 'done', page: await readActivePage() });
    } catch (error) {
      if (!(error instanceof PageReadError)) throw error;
      // Local DevTools only; nothing leaves the machine.
      console.error(error);
      setState({ status: 'error', message: error.message });
    }
  };

  return (
    <main>
      <h1>Sabiobra</h1>
      <RuntimeStatus onModelReady={setModel} />
      <p role="status">{ACCESS_TEXT[access]}</p>
      <button
        type="button"
        onClick={readPage}
        disabled={access !== 'granted' || state.status === 'reading'}
      >
        {state.status === 'reading' ? 'Reading…' : 'Read page'}
      </button>

      {state.status === 'error' && <p role="alert">{state.message}</p>}

      {state.status === 'done' && <JobAnalysis page={state.page} model={model} />}

      {state.status === 'done' && (
        <section aria-label="Captured text">
          <h2>{state.page.capture.title || 'Untitled page'}</h2>
          <p>
            Language: {state.page.capture.language ?? 'not declared'} · Blocks: {state.page.capture.blocks.length}
            {state.page.capture.truncated && ' · Truncated to fit the limit'}
          </p>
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
        </section>
      )}
    </main>
  );
}
