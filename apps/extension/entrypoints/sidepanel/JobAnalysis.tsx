import { useEffect, useRef, useState } from 'react';
import { selectionOnly } from '@sabiobra/browser-tools';
import type { PageCapture } from '@sabiobra/contracts';
import { extractJob, MAX_RUN_INSTRUCTION_LENGTH, type JobExtraction } from '@sabiobra/job-analyzer';
import { analysisFailure } from '@/utils/analysis-failure';
import { ollama } from '@/utils/ollama';
import { PageReadError, readActivePage, type ActivePage } from './read-page';

type Scope = 'page' | 'selection';

type AnalysisState =
  | { status: 'idle' }
  | { status: 'analyzing'; scope: Scope }
  | { status: 'done'; extraction: JobExtraction; durationMs: number; scope: Scope; blockCount: number }
  | { status: 'no-selection' }
  | { status: 'cancelled' }
  | { status: 'failed'; message: string };

/** Mounted for one captured page; unmounting (panel closed, page changed) cancels the analysis. */
export function JobAnalysis(props: { page: ActivePage; model: string | null; defaultRunInstruction: string }) {
  const { page, model, defaultRunInstruction } = props;
  const [state, setState] = useState<AnalysisState>({ status: 'idle' });
  // Prefilled with the saved default; an edit here applies to this page only.
  const [runInstruction, setRunInstruction] = useState(defaultRunInstruction);
  useEffect(() => setRunInstruction(defaultRunInstruction), [defaultRunInstruction]);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => () => controllerRef.current?.abort(), []);

  const analyze = async (chosenModel: string, scope: Scope) => {
    const controller = new AbortController();
    controllerRef.current = controller;
    setState({ status: 'analyzing', scope });
    const started = performance.now();
    try {
      let capture: PageCapture = page.capture;
      if (scope === 'selection') {
        // The page was read when the panel opened; the user selects text afterwards.
        const fresh = await readActivePage();
        if (controller.signal.aborted) {
          setState({ status: 'cancelled' });
          return;
        }
        if (fresh.capture.selectedBlockIds.length === 0) {
          setState({ status: 'no-selection' });
          return;
        }
        capture = selectionOnly(fresh.capture);
      }
      const extraction = await extractJob(
        (request, signal) => ollama.generate(request, signal),
        capture,
        chosenModel,
        controller.signal,
        { runInstruction },
      );
      setState({
        status: 'done',
        extraction,
        durationMs: performance.now() - started,
        scope,
        blockCount: capture.blocks.length,
      });
    } catch (error) {
      if (error instanceof PageReadError) {
        setState({ status: 'failed', message: error.message });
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

  const noText = page.capture.blocks.length === 0;
  const start = (scope: Scope) => {
    if (model !== null) void analyze(model, scope);
  };

  return (
    <section aria-label="Job analysis">
      {state.status === 'analyzing' ? (
        <>
          <p role="status">
            Analyzing {state.scope === 'selection' ? 'the selection' : 'the page'} with {model ?? 'the model'}… this can
            take a few minutes.
          </p>
          <button type="button" onClick={() => controllerRef.current?.abort()}>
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
          <button type="button" onClick={() => start('page')} disabled={model === null || noText}>
            Analyze job
          </button>{' '}
          <button
            type="button"
            onClick={() => start('selection')}
            disabled={model === null || noText}
            title="Select the job description on the page first"
          >
            Analyze selection
          </button>
        </>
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

function ExtractionView(props: { extraction: JobExtraction; durationMs: number; scopeText: string }) {
  const { title, requirements } = props.extraction;
  return (
    <div>
      <h2>{title ? title.text : 'Job title not stated'}</h2>
      {title && <Sources ids={title.sourceBlockIds} />}
      <p>
        {requirements.length} requirement(s) · {props.scopeText} · analyzed in {(props.durationMs / 1000).toFixed(1)} s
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
