import { useState } from 'react';
import type { PageCapture } from '@sabiobra/contracts';
import { PageReadError, readActivePage } from './read-page';
import { RuntimeStatus } from './RuntimeStatus';
import { usePageAccess, type PageAccess } from './use-page-access';

const ACCESS_TEXT: Record<PageAccess, string> = {
  checking: 'This tab: checking access…',
  granted: 'This tab: readable',
  denied: 'No access to this tab — click the Sabiobra icon in the toolbar.',
};

type ReadState =
  | { status: 'idle' }
  | { status: 'reading' }
  | { status: 'done'; capture: PageCapture }
  | { status: 'error'; message: string };

export function App() {
  const [state, setState] = useState<ReadState>({ status: 'idle' });
  const access = usePageAccess();

  const readPage = async () => {
    setState({ status: 'reading' });
    try {
      setState({ status: 'done', capture: await readActivePage() });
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
      <RuntimeStatus />
      <p role="status">{ACCESS_TEXT[access]}</p>
      <button
        type="button"
        onClick={readPage}
        disabled={access !== 'granted' || state.status === 'reading'}
      >
        {state.status === 'reading' ? 'Reading…' : 'Read page'}
      </button>

      {state.status === 'error' && <p role="alert">{state.message}</p>}

      {state.status === 'done' && (
        <section>
          <h2>{state.capture.title || 'Untitled page'}</h2>
          <p>
            Language: {state.capture.language ?? 'not declared'} · Blocks: {state.capture.blocks.length}
            {state.capture.truncated && ' · Truncated to fit the limit'}
          </p>
          <ol>
            {state.capture.blocks.map((block) => (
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
