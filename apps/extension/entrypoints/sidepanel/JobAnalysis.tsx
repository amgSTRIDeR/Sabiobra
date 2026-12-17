import { useEffect, useState, useSyncExternalStore } from 'react';
import {
  modelChoiceKey,
  type Capability,
  type DocumentLibrary,
  type ModelChoice,
  type Skill,
  type UserContext,
} from '@sabiobra/contracts';
import { TaskBusyError } from '@sabiobra/core';
import { aboutMeFacts, extractionKey, extractJob } from '@sabiobra/job-analyzer';
import {
  analysisRunner,
  fitStages,
  tailoredCvs,
  type AnalysisMeta,
  type AnalysisResult,
  type PanelResult,
} from '@/utils/analysis-cache';
import { analysisFailure } from '@/utils/analysis-failure';
import { checkFit, fitKey } from '@/utils/check-fit';
import { skillProblems } from '@/utils/skills';
import { jobSubject, subjectLine } from '@/utils/result-subject';
import { meter } from '@/utils/usage';
import { cvRunKey, cvSkipReason, writeCv, type CvResult } from '@/utils/write-cv';
import { generateFor } from '@sabiobra/llm';
import { buildProviders, checkProviderAccess, modelLabel } from '@/utils/providers';
import type { ReadyModels } from '@/hooks/use-ready-models';
import { CvResultView } from './CvResultView';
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
const LATER: Partial<Record<Capability, string>> = { 'cover-letter': 'a cover letter', text: 'a text' };

const canRun = (skill: Skill) => skill.capabilities.includes('analyze') || skill.capabilities.includes('cv');
const writesCv = (skill: Skill) => skill.capabilities.includes('cv');

/**
 * Runs the user's skills on one captured page. With About me or criteria a skill with `analyze`
 * checks fit under the skill's instruction, otherwise it reads the job's requirements; a skill with
 * `cv` then tailors one of its CVs to the job. The work runs in the panel-wide runner, so leaving this tab does not stop it;
 * coming back joins it or shows its result.
 */
export function JobAnalysis(props: {
  page: ActivePage;
  ready: ReadyModels | null;
  userContext: UserContext | null;
  skills: Skill[] | null;
  /** Null while it is read or when it cannot be read: skills that write a CV wait for it. */
  library: DocumentLibrary | null;
}) {
  const { page, ready, userContext, skills, library } = props;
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

  // Without About me or criteria, or without `analyze`, there is nothing to check: read the requirements.
  const kindOf = (skill: Skill): Kind => (hasProfile && skill.capabilities.includes('analyze') ? 'fit' : 'extraction');

  const fitInput = (models: ReadyModels['models'], skill: Skill, context: UserContext) => ({
    capture: page.capture,
    models,
    context,
    skillInstruction: skill.instruction,
    describeModel: modelLabel,
  });

  /** The key of a skill's run on this page; the CV part adds to the key of the analysis. */
  const runKey = (models: ReadyModels['models'], skill: Skill, fileId: string | null): string => {
    const analysis =
      kindOf(skill) === 'fit' && userContext !== null
        ? fitKey(fitInput(models, skill, userContext))
        : extractionKey(page.capture, modelChoiceKey(models['job-analyzer.extract']));
    if (!writesCv(skill) || library === null) return analysis;
    return cvRunKey(analysis, {
      skill,
      library,
      aboutMe: userContext?.aboutMe ?? '',
      model: models['cv-builder.tailor'],
      fileId,
    });
  };

  // Back on this tab: join the skill that is still running for it, or show an earlier result.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `follow` and `runKey` only read props and set state; listing them would rerun this on every render.
  useEffect(() => {
    if (state.status !== 'idle') return;
    if (ownRunning) {
      setState({ status: 'analyzing', skillName: ownRunning.meta.skillName, scope: ownRunning.meta.scope });
      void follow(ownRunning.promise, ownRunning.meta, null);
      return;
    }
    if (ready === null) return;
    const { models } = ready;
    // The run of any skill, in the order of the skills, then the plain extraction. A CV for another
    // base CV than the picked one is not looked for: the user chose it after the run.
    const bySkill = (skills ?? []).filter(canRun).reduce<{ skill: Skill; result: PanelResult } | undefined>((found, skill) => {
      if (found) return found;
      const result = analysisRunner.peek(runKey(models, skill, null));
      return result ? { skill, result } : undefined;
    }, undefined);
    const extraction = analysisRunner.peek(extractionKey(page.capture, modelChoiceKey(models['job-analyzer.extract'])));
    const earlier = bySkill ?? (extraction ? { skill: null, result: extraction } : undefined);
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
  }, [ownRunning, ready, page, userContext, hasProfile, skills, library, state.status]);

  const run = async ({ models, providers }: ReadyModels, skill: Skill, fileId: string | null = null) => {
    const generator = (choice: ModelChoice) => generateFor(choice, buildProviders(providers));
    const { scope, capture } = page;
    const kind = kindOf(skill);
    setState({ status: 'analyzing', skillName: skill.name, scope });
    const startedAt = performance.now();
    const meta: AnalysisMeta = { tabId, kind, skillName: skill.name, scope, blockCount: capture.blocks.length, startedAt };
    const extract = models['job-analyzer.extract'];
    const tailor = models['cv-builder.tailor'];

    const analyse = async (signal: AbortSignal, setProgress: (progress: string) => void): Promise<AnalysisResult> => {
      if (kind === 'fit' && userContext !== null) {
        await checkProviderAccess(Object.values(models), providers, hasPermission);
        return {
          kind: 'fit',
          report: await checkFit(generator, fitStages, fitInput(models, skill, userContext), signal, setProgress),
        };
      }
      setProgress(`reading the job · ${modelLabel(extract)}`);
      await checkProviderAccess(writesCv(skill) ? [extract, tailor] : [extract], providers, hasPermission);
      const counter = meter('extract', extract, generator(extract));
      const key = extractionKey(capture, modelChoiceKey(extract));
      const { value, reused } = await fitStages.extraction.getOrCompute(key, () =>
        extractJob(counter.generate, capture, extract.model, signal),
      );
      return { kind: 'extraction', extraction: value, usage: [counter.usage({ reused })] };
    };

    const writeTheCv = async (
      analysis: AnalysisResult,
      signal: AbortSignal,
      setProgress: (progress: string) => void,
    ): Promise<CvResult | null> => {
      if (!writesCv(skill) || library === null) return null;
      const verdict = analysis.kind === 'fit' ? (analysis.report.verdict?.verdict ?? null) : null;
      const reason = cvSkipReason(skill, verdict);
      if (reason !== null) return { status: 'skipped', reason };
      const extraction = analysis.kind === 'fit' ? analysis.report.extraction : analysis.extraction;
      setProgress(`writing the CV · ${modelLabel(tailor)}`);
      const { outcome, usage } = await writeCv(
        generator(tailor),
        tailoredCvs,
        { skill, library, extraction, aboutMe: userContext?.aboutMe ?? '', model: tailor, fileId },
        signal,
      );
      return { ...outcome, usage };
    };

    await follow(
      analysisRunner.run(
        runKey(models, skill, fileId),
        async (signal, setProgress) => {
          const analysis = await analyse(signal, setProgress);
          return { ...analysis, cv: await writeTheCv(analysis, signal, setProgress) };
        },
        meta,
      ),
      meta,
      skill,
    );
  };

  const noText = page.capture.blocks.length === 0;
  const cannotStart = ready === null || noText || busyElsewhere;
  const start = (skill: Skill, fileId: string | null = null) => {
    if (ready !== null) void run(ready, skill, fileId);
  };
  /** Why a skill cannot start: a CV skill needs the library and a CV in it; null when it can. */
  const blocked = (skill: Skill): string | null => {
    if (!canRun(skill)) return 'Skills without "Check fit" or a CV run in a next version.';
    if (!writesCv(skill)) return null;
    if (library === null) return 'The library cannot be read yet. Check it in settings.';
    const problems = skillProblems(skill, library);
    return problems.length > 0 ? `${problems.join(' ')} Fix it in settings.` : null;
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
                disabled={cannotStart || blocked(skill) !== null}
                title={blocked(skill) ?? undefined}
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
            <strong>
              {subjectLine(
                jobSubject(state.result.kind === 'fit' ? state.result.report.extraction : state.result.extraction),
                page.capture.title,
              ) ?? 'Untitled page'}
            </strong>
          </p>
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
          {state.result.cv !== null && (
            <CvResultView
              cv={state.result.cv}
              busy={cannotStart || state.skill === null}
              onChoose={(fileId) => {
                if (state.skill !== null) start(state.skill, fileId);
              }}
            />
          )}
          <UsageView
            usage={[
              ...(state.result.kind === 'fit' ? state.result.report.usage : state.result.usage),
              ...(state.result.cv?.status === 'written' ? [state.result.cv.usage] : []),
            ]}
            earlierRun={state.durationMs === null}
          />
          {state.skill !== null && <LaterParts skill={state.skill} />}
        </>
      )}
    </section>
  );
}

/** What else the skill is set to do; this version runs its analysis and its CV. */
function LaterParts(props: { skill: Skill }) {
  const later = props.skill.capabilities.flatMap((capability) => LATER[capability] ?? []);
  if (later.length === 0) return null;
  return <p role="note">This skill also writes {later.join(', ')}. That part comes in a next version; the rest above is done.</p>;
}
