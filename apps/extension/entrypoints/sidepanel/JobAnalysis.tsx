import { useEffect, useState, useSyncExternalStore } from 'react';
import { selectionOnly } from '@sabiobra/browser-tools';
import type { PageCapture } from '@sabiobra/contracts';
import { TaskBusyError } from '@sabiobra/core';
import { extractionKey, extractJob, MAX_RUN_INSTRUCTION_LENGTH, type JobExtraction } from '@sabiobra/job-analyzer';
import { extractionRunner, type AnalysisMeta } from '@/utils/analysis-cache';
import { analysisFailure } from '@/utils/analysis-failure';
import { ollama } from '@/utils/ollama';
import { PageReadError, readActivePage, type ActivePage } from './read-page';

type Scope = AnalysisMeta['scope'];

type AnalysisState =
  | { status: 'idle' }
  | { status: 'analyzing'; scope: Scope }
  | {
      status: 'done';
      extraction: JobExtraction;
      /** Null when the result was reused from earlier in this session. */
      durationMs: number | null;
      scope: Scope;
      blockCount: number;
    }
  | { status: 'no-selection' }
  | { status: 'cancelled' }
  | { status: 'failed'; message: string };

const subscribe = (listener: () => void) => extractionRunner.subscribe(listener);
const getRunning = () => extractionRunner.current;

/**
 * Shows the analysis of one captured page. The analysis itself runs in the panel-wide runner, so
 * leaving this tab does not stop it; coming back joins it or shows its result.
 */
export function JobAnalysis(props: { page: ActivePage; model: string | null; defaultRunInstruction: string }) {
  const { page, model, defaultRunInstruction } = props;
  const [state, setState] = useState<AnalysisState>({ status: 'idle' });
  // Prefilled with the saved default; an edit here applies to this page only.
  const [runInstruction, setRunInstruction] = useState(defaultRunInstruction);
  useEffect(() => setRunInstruction(defaultRunInstruction), [defaultRunInstruction]);

  const running = useSyncExternalStore(subscribe, getRunning);
  const tabId = page.target.tabId;
  const ownRunning = running !== null && running.meta.tabId === tabId ? running : null;
  const busyElsewhere = running !== null && ownRunning === null;

  const follow = async (promise: Promise<{ value: JobExtraction; reused: boolean }>, meta: AnalysisMeta) => {
    try {
      const { value, reused } = await promise;
      setState({
        status: 'done',
        extraction: value,
        durationMs: reused ? null : performance.now() - meta.startedAt,
        scope: meta.scope,
        blockCount: meta.blockCount,
      });
    } catch (error) {
      if (error instanceof TaskBusyError) {
        setState({ status: 'failed', message: 'Another analysis is running in this panel. Cancel it or wait.' });
        return;
      }
      const failure = analysisFailure(error, browser.runtime.id);
      if (failure.kind === 'cancelled') {
        setState({ status: 'cancelled' });
      } else {
        // Local DevTools only: the code and HTTP status, never prompts or page content.
        console.warn(`Job analysis failed: ${failure.diagnostic}`);
        setState({ status: 'failed', message: failure.message });
      }
    }
  };

  // Back on this tab: join the analysis that is still running for it, or show an earlier result.
  useEffect(() => {
    if (state.status !== 'idle') return;
    if (ownRunning) {
      setState({ status: 'analyzing', scope: ownRunning.meta.scope });
      void follow(ownRunning.promise, ownRunning.meta);
      return;
    }
    if (model === null) return;
    const extraction = extractionRunner.peek(extractionKey(page.capture, model, { runInstruction }));
    if (extraction) {
      setState({ status: 'done', extraction, durationMs: null, scope: 'page', blockCount: page.capture.blocks.length });
    }
    // `follow` is left out on purpose: it only sets state, and listing it would rerun this on every render.
  }, [ownRunning, model, page, runInstruction, state.status]);

  const analyze = async (chosenModel: string, scope: Scope) => {
    setState({ status: 'analyzing', scope });
    const startedAt = performance.now();
    let capture: PageCapture = page.capture;
    if (scope === 'selection') {
      try {
        // The page was read when the panel opened; the user selects text afterwards.
        const fresh = await readActivePage();
        if (fresh.capture.selectedBlockIds.length === 0) {
          setState({ status: 'no-selection' });
          return;
        }
        capture = selectionOnly(fresh.capture);
      } catch (error) {
        if (!(error instanceof PageReadError)) throw error;
        setState({ status: 'failed', message: error.message });
        return;
      }
    }
    const options = { runInstruction };
    const meta: AnalysisMeta = { tabId, scope, blockCount: capture.blocks.length, startedAt };
    const generate = ollama.generate.bind(ollama);
    await follow(
      extractionRunner.run(
        extractionKey(capture, chosenModel, options),
        (signal) => extractJob(generate, capture, chosenModel, signal, options),
        meta,
      ),
      meta,
    );
  };

  const noText = page.capture.blocks.length === 0;
  const start = (scope: Scope) => {
    if (model !== null) void analyze(model, scope);
  };
  const cannotStart = model === null || noText || busyElsewhere;

  return (
    <section aria-label="Job analysis">
      {state.status === 'analyzing' ? (
        <>
          <p role="status">
            Analyzing {state.scope === 'selection' ? 'the selection' : 'the page'} with {model ?? 'the model'}… this can
            take a few minutes. You can switch tabs meanwhile.
          </p>
          <button type="button" onClick={() => extractionRunner.cancel()}>
            Cancel
          </button>
        </>
      ) : (
        <>
          <details>
            <summary>Instruction for this run{runInstruction.trim() !== '' && ' · set'}</summary>
            <textarea
              value={runInstruction}
              onChange={(event) => setRunInstruction(event.target.value)}
              maxLength={MAX_RUN_INSTRUCTION_LENGTH}
              rows={3}
              placeholder="e.g. Ignore soft skills"
              aria-label="Instruction for this run"
            />
            <small>
              {runInstruction.length}/{MAX_RUN_INSTRUCTION_LENGTH}
            </small>
          </details>
          <button type="button" onClick={() => start('page')} disabled={cannotStart}>
            Analyze job
          </button>{' '}
          <button
            type="button"
            onClick={() => start('selection')}
            disabled={cannotStart}
            title="Select the job description on the page first"
          >
            Analyze selection
          </button>
        </>
      )}
      {busyElsewhere && state.status !== 'analyzing' && (
        <p role="status">
          Another analysis is running in this panel.{' '}
          <button type="button" onClick={() => extractionRunner.cancel()}>
            Cancel it
          </button>
        </p>
      )}
      {model === null && state.status !== 'analyzing' && <p>Choose a local model above to analyze this page.</p>}
      {noText && <p>This page has no readable text to analyze.</p>}

      {state.status === 'no-selection' && (
        <p role="alert">Nothing is selected on the page. Select the job description with the mouse, then try again.</p>
      )}
      {state.status === 'cancelled' && <p role="status">Analysis cancelled.</p>}
      {state.status === 'failed' && <p role="alert">{state.message}</p>}
      {state.status === 'done' && (
        <ExtractionView
          extraction={state.extraction}
          durationMs={state.durationMs}
          scopeText={state.scope === 'selection' ? `selection of ${state.blockCount} block(s)` : 'whole page'}
        />
      )}
    </section>
  );
}

function ExtractionView(props: { extraction: JobExtraction; durationMs: number | null; scopeText: string }) {
  const { title, requirements } = props.extraction;
  return (
    <div>
      <h2>{title ? title.text : 'Job title not stated'}</h2>
      {title && <Sources ids={title.sourceBlockIds} />}
      <p>
        {requirements.length} requirement(s) · {props.scopeText} ·{' '}
        {props.durationMs === null
          ? 'from earlier in this session'
          : `analyzed in ${(props.durationMs / 1000).toFixed(1)} s`}
      </p>
      <ul>
        {requirements.map((requirement, index) => (
          // The model's list has no stable IDs; the order never changes after rendering.
          <li key={index}>
            <strong>{requirement.importance}</strong> {requirement.text} <Sources ids={requirement.sourceBlockIds} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function Sources({ ids }: { ids: string[] }) {
  return <small>(source: {ids.join(', ')})</small>;
}
