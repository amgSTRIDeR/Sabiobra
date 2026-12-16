import { useEffect, useState, useSyncExternalStore } from 'react';
import { modelChoiceKey, type Capability, type ModelChoice, type Skill, type UserContext } from '@sabiobra/contracts';
import { TaskBusyError } from '@sabiobra/core';
import { aboutMeFacts, extractionKey, extractJob } from '@sabiobra/job-analyzer';
import { analysisRunner, fitStages, type AnalysisMeta, type PanelResult } from '@/utils/analysis-cache';
import { analysisFailure } from '@/utils/analysis-failure';
import { checkFit, fitKey } from '@/utils/check-fit';
import { meter } from '@/utils/usage';
import { generateFor } from '@sabiobra/llm';
import { buildProviders, checkProviderAccess, modelLabel } from '@/utils/providers';
import type { ReadyModels } from '@/hooks/use-ready-models';
import { ExtractionView } from './ExtractionView';
import { FitReportView } from './FitReportView';
import { UsageView } from './UsageView';
import type { ActivePage } from './read-page';

type Kind = AnalysisMeta['kind'];
type Scope = AnalysisMeta['scope'];

type AnalysisState =
  | { status: 'idle' }
  | { status: 'analyzing'; skillName: string; scope: Scope }
  | {
      status: 'done';
      /** Null for a result from earlier in this session, which any skill may have produced. */
      skill: Skill | null;
      result: PanelResult;
      /** Null when the result was reused from earlier in this session. */
      durationMs: number | null;
      scope: Scope;
      blockCount: number;
    }
  | { status: 'cancelled' }
  | { status: 'failed'; message: string };

const subscribe = (listener: () => void) => analysisRunner.subscribe(listener);
const getRunning = () => analysisRunner.current;
const hasPermission = (originPattern: string) => browser.permissions.contains({ origins: [originPattern] });

/** Parts of a skill that this version cannot run yet; the skill runs its analysis and says so. */
const LATER: Partial<Record<Capability, string>> = { cv: 'a CV', 'cover-letter': 'a cover letter', text: 'a text' };

const canRun = (skill: Skill) => skill.capabilities.includes('analyze');

/**
 * Runs the user's skills on one captured page. Analysis is the part that runs today: with About me
 * or criteria it checks fit under the skill's instruction, without them it reads the job's
 * requirements. The work runs in the panel-wide runner, so leaving this tab does not stop it;
 * coming back joins it or shows its result.
 */
export function JobAnalysis(props: {
  page: ActivePage;
  ready: ReadyModels | null;
  userContext: UserContext | null;
  skills: Skill[] | null;
}) {
  const { page, ready, userContext, skills } = props;
  const [state, setState] = useState<AnalysisState>({ status: 'idle' });

  const running = useSyncExternalStore(subscribe, getRunning);
  const tabId = page.target.tabId;
  const ownRunning = running !== null && running.meta.tabId === tabId ? running : null;
  const busyElsewhere = running !== null && ownRunning === null;

  const follow = async (promise: Promise<{ value: PanelResult; reused: boolean }>, meta: AnalysisMeta, skill: Skill | null) => {
    try {
      const { value, reused } = await promise;
      setState({
        status: 'done',
        skill,
        result: value,
        durationMs: reused ? null : performance.now() - meta.startedAt,
        scope: meta.scope,
        blockCount: meta.blockCount,
      });
    } catch (error) {
      if (error instanceof TaskBusyError) {
        setState({ status: 'failed', message: 'Another skill is running in this panel. Cancel it or wait.' });
        return;
      }
      const failure = analysisFailure(error);
      if (failure.kind === 'cancelled') {
        setState({ status: 'cancelled' });
      } else {
        // Local DevTools only: the code and HTTP status, never prompts or page content.
        console.warn(`Job analysis failed: ${failure.diagnostic}`);
        setState({ status: 'failed', message: failure.message });
      }
    }
  };

  const hasProfile = userContext !== null && (aboutMeFacts(userContext.aboutMe).length > 0 || userContext.criteria.length > 0);

  // Back on this tab: join the skill that is still running for it, or show an earlier result.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `follow` only sets state; listing it would rerun this on every render.
  useEffect(() => {
    if (state.status !== 'idle') return;
    if (ownRunning) {
      setState({ status: 'analyzing', skillName: ownRunning.meta.skillName, scope: ownRunning.meta.scope });
      void follow(ownRunning.promise, ownRunning.meta, null);
      return;
    }
    if (ready === null) return;
    const { models } = ready;
    // The fit check of any skill, in the order of the skills, then the plain extraction.
    const fit =
      userContext === null || !hasProfile
        ? undefined
        : (skills ?? []).filter(canRun).reduce<{ skill: Skill; result: PanelResult } | undefined>((found, skill) => {
            if (found) return found;
            const result = analysisRunner.peek(
              fitKey({ capture: page.capture, models, context: userContext, skillInstruction: skill.instruction }),
            );
            return result ? { skill, result } : undefined;
          }, undefined);
    const extraction = analysisRunner.peek(extractionKey(page.capture, modelChoiceKey(models['job-analyzer.extract'])));
    const earlier = fit ?? (extraction ? { skill: null, result: extraction } : undefined);
    if (earlier) {
      setState({
        status: 'done',
        skill: earlier.skill,
        result: earlier.result,
        durationMs: null,
        scope: page.scope,
        blockCount: page.capture.blocks.length,
      });
    }
  }, [ownRunning, ready, page, userContext, hasProfile, skills, state.status]);

  const run = async ({ models, providers }: ReadyModels, skill: Skill) => {
    const generator = (choice: ModelChoice) => generateFor(choice, buildProviders(providers));
    const { scope, capture } = page;
    // Without About me or criteria there is nothing to check the job against: read its requirements.
    const kind: Kind = hasProfile ? 'fit' : 'extraction';
    setState({ status: 'analyzing', skillName: skill.name, scope });
    const startedAt = performance.now();
    const meta: AnalysisMeta = { tabId, kind, skillName: skill.name, scope, blockCount: capture.blocks.length, startedAt };
    if (kind === 'fit' && userContext !== null) {
      const input = {
        capture,
        models,
        context: userContext,
        skillInstruction: skill.instruction,
        describeModel: modelLabel,
      };
      await follow(
        analysisRunner.run(
          fitKey(input),
          async (signal, setProgress) => ({
            kind: 'fit',
            report: await (async () => {
              await checkProviderAccess(Object.values(models), providers, hasPermission);
              return checkFit(generator, fitStages, input, signal, setProgress);
            })(),
          }),
          meta,
        ),
        meta,
        skill,
      );
    } else {
      const extract = models['job-analyzer.extract'];
      const key = extractionKey(capture, modelChoiceKey(extract));
      await follow(
        analysisRunner.run(
          key,
          async (signal, setProgress) => {
            setProgress(`reading the job · ${modelLabel(extract)}`);
            await checkProviderAccess([extract], providers, hasPermission);
            const counter = meter('extract', extract, generator(extract));
            const { value, reused } = await fitStages.extraction.getOrCompute(key, () =>
              extractJob(counter.generate, capture, extract.model, signal),
            );
            return { kind: 'extraction', extraction: value, usage: [counter.usage({ reused })] };
          },
          meta,
        ),
        meta,
        skill,
      );
    }
  };

  const noText = page.capture.blocks.length === 0;
  const cannotStart = ready === null || noText || busyElsewhere;
  const start = (skill: Skill) => {
    if (ready !== null) void run(ready, skill);
  };

  return (
    <section aria-label="Skills">
      {state.status === 'analyzing' ? (
        <>
          <p role="status">
            {state.skillName} on {state.scope === 'selection' ? 'the selection' : 'the page'}
            {ownRunning?.progress ? ` · ${ownRunning.progress}` : ''}… this can take a few minutes. You can switch tabs meanwhile.
          </p>
          <button type="button" onClick={() => analysisRunner.cancel()}>
            Cancel
          </button>
        </>
      ) : (
        <>
          {skills?.length === 0 && (
            <p>
              No skills yet.{' '}
              <button type="button" onClick={() => void browser.runtime.openOptionsPage()}>
                Add one in settings
              </button>
            </p>
          )}
          {skills?.map((skill) => (
            <span key={skill.id}>
              <button
                type="button"
                onClick={() => start(skill)}
                disabled={cannotStart || !canRun(skill)}
                title={canRun(skill) ? undefined : 'Skills without "Check fit" run in a next version.'}
              >
                {skill.name}
              </button>{' '}
            </span>
          ))}
          {!hasProfile && userContext !== null && (
            <p>
              <small>
                Without About me or criteria a skill only reads the job's requirements. Add them in settings to check fit.
              </small>
            </p>
          )}
        </>
      )}
      {busyElsewhere && state.status !== 'analyzing' && (
        <p role="status">
          Another skill is running in this panel.{' '}
          <button type="button" onClick={() => analysisRunner.cancel()}>
            Cancel it
          </button>
        </p>
      )}
      {noText && <p>This page has no readable text to analyze.</p>}

      {state.status === 'cancelled' && <p role="status">Cancelled.</p>}
      {state.status === 'failed' && <p role="alert">{state.message}</p>}
      {state.status === 'done' && (
        <>
          <p>
            <small>
              {state.skill?.name ?? 'Earlier result'} ·{' '}
              {state.scope === 'selection' ? `selection of ${state.blockCount} block(s)` : 'whole page'} ·{' '}
              {state.durationMs === null ? 'from earlier in this session' : `done in ${(state.durationMs / 1000).toFixed(1)} s`}
            </small>
          </p>
          {state.result.kind === 'fit' ? (
            <FitReportView report={state.result.report} />
          ) : (
            <ExtractionView extraction={state.result.extraction} />
          )}
          <UsageView
            usage={state.result.kind === 'fit' ? state.result.report.usage : state.result.usage}
            earlierRun={state.durationMs === null}
          />
          {state.skill !== null && <LaterParts skill={state.skill} />}
        </>
      )}
    </section>
  );
}

/** What else the skill is set to do; this version runs only its analysis. */
function LaterParts(props: { skill: Skill }) {
  const later = props.skill.capabilities.flatMap((capability) => LATER[capability] ?? []);
  if (later.length === 0) return null;
  return (
    <p role="note">This skill also writes {later.join(', ')}. That part comes in a next version; the analysis above is done.</p>
  );
}
