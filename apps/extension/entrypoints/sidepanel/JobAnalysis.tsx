import { useEffect, useRef, useState } from 'react';
import { extractJob, type JobExtraction } from '@sabiobra/job-analyzer';
import { analysisFailure } from '@/utils/analysis-failure';
import { ollama } from '@/utils/ollama';
import type { ActivePage } from './read-page';

type AnalysisState =
  | { status: 'idle' }
  | { status: 'analyzing' }
  | { status: 'done'; extraction: JobExtraction; durationMs: number }
  | { status: 'cancelled' }
  | { status: 'failed'; message: string };

/** Mounted for one captured page; unmounting (panel closed, page changed) cancels the analysis. */
export function JobAnalysis({ page, model }: { page: ActivePage; model: string | null }) {
  const [state, setState] = useState<AnalysisState>({ status: 'idle' });
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => () => controllerRef.current?.abort(), []);

  const analyze = async (chosenModel: string) => {
    const controller = new AbortController();
    controllerRef.current = controller;
    setState({ status: 'analyzing' });
    const started = performance.now();
    try {
      const extraction = await extractJob(
        (request, signal) => ollama.generate(request, signal),
        page.capture,
        chosenModel,
        controller.signal,
      );
      setState({ status: 'done', extraction, durationMs: performance.now() - started });
    } catch (error) {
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

  const analyzing = state.status === 'analyzing';
  const noText = page.capture.blocks.length === 0;

  return (
    <section aria-label="Job analysis">
      {analyzing ? (
        <>
          <p role="status">Analyzing with {model ?? 'the model'}… this can take a few minutes on a CPU.</p>
          <button type="button" onClick={() => controllerRef.current?.abort()}>
            Cancel
          </button>
        </>
      ) : (
        <button type="button" onClick={() => model && void analyze(model)} disabled={model === null || noText}>
          Analyze job
        </button>
      )}
      {model === null && !analyzing && <p>Choose a local model above to analyze this page.</p>}
      {noText && <p>This page has no readable text to analyze.</p>}

      {state.status === 'cancelled' && <p role="status">Analysis cancelled.</p>}
      {state.status === 'failed' && <p role="alert">{state.message}</p>}
      {state.status === 'done' && <ExtractionView extraction={state.extraction} durationMs={state.durationMs} />}
    </section>
  );
}

function ExtractionView({ extraction, durationMs }: { extraction: JobExtraction; durationMs: number }) {
  const { title, requirements } = extraction;
  return (
    <div>
      <h2>{title ? title.text : 'Job title not stated'}</h2>
      {title && <Sources ids={title.sourceBlockIds} />}
      <p>
        {requirements.length} requirement(s) · analyzed in {(durationMs / 1000).toFixed(1)} s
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
