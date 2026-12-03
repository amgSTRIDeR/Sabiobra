import { useEffect, useState, useSyncExternalStore } from 'react';
import { selectionOnly } from '@sabiobra/browser-tools';
import { modelChoiceKey, type ModelChoice, type PageCapture, type UserContext } from '@sabiobra/contracts';
import { TaskBusyError } from '@sabiobra/core';
import { aboutMeFacts, extractionKey, extractJob, MAX_RUN_INSTRUCTION_LENGTH } from '@sabiobra/job-analyzer';
import { analysisRunner, fitStages, type AnalysisMeta, type PanelResult } from '@/utils/analysis-cache';
import { analysisFailure } from '@/utils/analysis-failure';
import { checkFit, fitKey } from '@/utils/check-fit';
import { generateFor } from '@sabiobra/llm';
import { buildProviders, checkCloudAccess, modelLabel } from '@/utils/providers';
import type { ReadyModels } from './ModelsPanel';
import { ExtractionView } from './ExtractionView';
import { FitReportView } from './FitReportView';
import { PageReadError, readActivePage, type ActivePage } from './read-page';

type Kind = AnalysisMeta['kind'];
type Scope = AnalysisMeta['scope'];

type AnalysisState =
  | { status: 'idle' }
  | { status: 'analyzing'; kind: Kind; scope: Scope }
  | {
      status: 'done';
      result: PanelResult;
      /** Null when the result was reused from earlier in this session. */
      durationMs: number | null;
      scope: Scope;
      blockCount: number;
    }
  | { status: 'no-selection' }
  | { status: 'cancelled' }
  | { status: 'failed'; message: string };

const subscribe = (listener: () => void) => analysisRunner.subscribe(listener);
const getRunning = () => analysisRunner.current;
const hasPermission = (originPattern: string) => browser.permissions.contains({ origins: [originPattern] });

/**
 * Analyses one captured page: "Analyze job" extracts the posting, "Check fit" also matches it with
 * About me and checks the criteria. The work runs in the panel-wide runner, so leaving this tab does
 * not stop it; coming back joins it or shows its result.
 */
export function JobAnalysis(props: { page: ActivePage; ready: ReadyModels | null; userContext: UserContext | null }) {
  const { page, ready, userContext } = props;
  const [state, setState] = useState<AnalysisState>({ status: 'idle' });
  const [selectionOnlyScope, setSelectionOnlyScope] = useState(false);
  // Prefilled with the saved default; an edit here applies to this page only.
  const defaultRunInstruction = userContext?.defaultRunInstruction ?? '';
  const [runInstruction, setRunInstruction] = useState(defaultRunInstruction);
  useEffect(() => setRunInstruction(defaultRunInstruction), [defaultRunInstruction]);

  const running = useSyncExternalStore(subscribe, getRunning);
  const tabId = page.target.tabId;
  const ownRunning = running !== null && running.meta.tabId === tabId ? running : null;
  const busyElsewhere = running !== null && ownRunning === null;

  const follow = async (promise: Promise<{ value: PanelResult; reused: boolean }>, meta: AnalysisMeta) => {
    try {
      const { value, reused } = await promise;
      setState({
        status: 'done',
        result: value,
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
      setState({ status: 'analyzing', kind: ownRunning.meta.kind, scope: ownRunning.meta.scope });
      void follow(ownRunning.promise, ownRunning.meta);
      return;
    }
    if (ready === null) return;
    const { models } = ready;
    const fit =
      userContext === null
        ? undefined
        : analysisRunner.peek(fitKey({ capture: page.capture, models, context: userContext, runInstruction }));
    const earlier = fit ?? analysisRunner.peek(extractionKey(page.capture, modelChoiceKey(models['job-analyzer.extract'])));
    if (earlier) {
      setState({ status: 'done', result: earlier, durationMs: null, scope: 'page', blockCount: page.capture.blocks.length });
    }
    // `follow` is left out on purpose: it only sets state, and listing it would rerun this on every render.
  }, [ownRunning, ready, page, userContext, runInstruction, state.status]);

  const analyze = async ({ models, providers }: ReadyModels, kind: Kind) => {
    const generator = (choice: ModelChoice) => generateFor(choice, buildProviders(providers));
    const scope: Scope = selectionOnlyScope ? 'selection' : 'page';
    setState({ status: 'analyzing', kind, scope });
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
    const meta: AnalysisMeta = { tabId, kind, scope, blockCount: capture.blocks.length, startedAt };
    if (kind === 'fit' && userContext !== null) {
      const input = {
        capture,
        models,
        context: userContext,
        runInstruction,
        describeModel: (choice: ModelChoice) => modelLabel(choice, providers),
      };
      await follow(
        analysisRunner.run(
          fitKey(input),
          async (signal, setProgress) => ({
            kind: 'fit',
            report: await (async () => {
              await checkCloudAccess(Object.values(models), providers, hasPermission);
              return checkFit(generator, fitStages, input, signal, setProgress);
            })(),
          }),
          meta,
        ),
        meta,
      );
    } else {
      const extract = models['job-analyzer.extract'];
      const key = extractionKey(capture, modelChoiceKey(extract));
      await follow(
        analysisRunner.run(
          key,
          async (signal, setProgress) => {
            setProgress(`reading the job · ${modelLabel(extract, providers)}`);
            await checkCloudAccess([extract], providers, hasPermission);
            const { value } = await fitStages.extraction.getOrCompute(key, () =>
              extractJob(generator(extract), capture, extract.model, signal),
            );
            return { kind: 'extraction', extraction: value };
          },
          meta,
        ),
        meta,
      );
    }
  };

  const noText = page.capture.blocks.length === 0;
  const cannotStart = ready === null || noText || busyElsewhere;
  const hasProfile =
    userContext !== null && (aboutMeFacts(userContext.aboutMe).length > 0 || userContext.criteria.length > 0);
  const start = (kind: Kind) => {
    if (ready !== null) void analyze(ready, kind);
  };

  return (
    <section aria-label="Job analysis">
      {state.status === 'analyzing' ? (
        <>
          <p role="status">
            {state.kind === 'fit' ? 'Checking fit' : 'Analyzing'}{' '}
            {state.scope === 'selection' ? 'the selection' : 'the page'}
            {ownRunning?.progress ? ` · ${ownRunning.progress}` : ''}… this can take a few minutes. You can switch
            tabs meanwhile.
          </p>
          <button type="button" onClick={() => analysisRunner.cancel()}>
            Cancel
          </button>
        </>
      ) : (
        <>
          <label>
            <input
              type="checkbox"
              checked={selectionOnlyScope}
              onChange={(event) => setSelectionOnlyScope(event.target.checked)}
            />{' '}
            Selected text only
          </label>
          <br />
          <button type="button" onClick={() => start('extraction')} disabled={cannotStart}>
            Analyze job
          </button>{' '}
          <button
            type="button"
            onClick={() => start('fit')}
            disabled={cannotStart || !hasProfile}
            title={hasProfile ? 'Analyze the job, then match it with About me and check your criteria' : undefined}
          >
            Check fit
          </button>
          <details>
            <summary>Instruction for Check fit{runInstruction.trim() !== '' && ' · set'}</summary>
            <textarea
              value={runInstruction}
              onChange={(event) => setRunInstruction(event.target.value)}
              maxLength={MAX_RUN_INSTRUCTION_LENGTH}
              rows={6}
              placeholder="e.g. Treat export control rules as a dealbreaker. Write the reasons in Russian."
              aria-label="Instruction for Check fit"
            />
            <small>
              {runInstruction.length}/{MAX_RUN_INSTRUCTION_LENGTH} · for this page only; the saved default is above
            </small>
          </details>
          {!hasProfile && userContext !== null && <p>Fill in About me or criteria above to check fit.</p>}
        </>
      )}
      {busyElsewhere && state.status !== 'analyzing' && (
        <p role="status">
          Another analysis is running in this panel.{' '}
          <button type="button" onClick={() => analysisRunner.cancel()}>
            Cancel it
          </button>
        </p>
      )}
      {ready === null && state.status !== 'analyzing' && <p>Choose models above to analyze this page.</p>}
      {noText && <p>This page has no readable text to analyze.</p>}

      {state.status === 'no-selection' && (
        <p role="alert">Nothing is selected on the page. Select the job description with the mouse, then try again.</p>
      )}
      {state.status === 'cancelled' && <p role="status">Analysis cancelled.</p>}
      {state.status === 'failed' && <p role="alert">{state.message}</p>}
      {state.status === 'done' && (
        <>
          <p>
            <small>
              {state.scope === 'selection' ? `Selection of ${state.blockCount} block(s)` : 'Whole page'} ·{' '}
              {state.durationMs === null
                ? 'from earlier in this session'
                : `done in ${(state.durationMs / 1000).toFixed(1)} s`}
            </small>
          </p>
          {state.result.kind === 'fit' ? (
            <FitReportView report={state.result.report} />
          ) : (
            <ExtractionView extraction={state.result.extraction} />
          )}
        </>
      )}
    </section>
  );
}
