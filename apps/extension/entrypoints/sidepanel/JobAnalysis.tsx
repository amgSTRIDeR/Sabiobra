import { useEffect, useState, useSyncExternalStore } from 'react';
import { factsWithMaterials, skillMaterials } from '@/utils/materials';
import type { SettingsTab } from '@/utils/settings-tab';
import {
  modelChoiceKey,
  type Capability,
  type DocumentLibrary,
  type ModelChoice,
  type PageCapture,
  type Skill,
  type UserContext,
} from '@sabiobra/contracts';
import { TaskBusyError } from '@sabiobra/core';
import { aboutMeFacts, extractionKey, extractJob, type JobExtraction } from '@sabiobra/job-analyzer';
import {
  analysisRunner,
  fitStages,
  tabResults,
  tailoredCvs,
  type AnalysisMeta,
  type AnalysisResult,
  type PanelResult,
  type TabResult,
} from '@/utils/analysis-cache';
import { analysisFailure } from '@/utils/analysis-failure';
import { checkFit, fitKey, fitStepCount } from '@/utils/check-fit';
import { runProgress, type RunPlan, type RunProgress } from '@/utils/run-progress';
import { skillLine } from '@/utils/skill-line';
import { skillProblems } from '@/utils/skills';
import { meter } from '@/utils/usage';
import { cvRunKey, cvSkipReason, writeCv, type CvResult } from '@/utils/write-cv';
import { generateFor } from '@sabiobra/llm';
import { buildProviders, checkProviderAccess, modelLabel } from '@/utils/providers';
import type { ReadyModels } from '@/hooks/use-ready-models';
import { CvStep } from './CvStep';
import { ExtractionView } from './ExtractionView';
import { FitStep } from './FitStep';
import { RunStatus, Subject, TimelineStep } from './Timeline';
import { UsageView } from './UsageView';
import { PageReadError, readForSkill } from './read-page';
import { Tooltip } from '@/components/Tooltip';

type Kind = AnalysisMeta['kind'];
type Scope = AnalysisMeta['scope'];

/** The text a skill runs on, read when it starts. */
interface SkillInput {
  scope: Scope;
  capture: PageCapture;
}

type AnalysisState =
  | { status: 'idle' }
  | { status: 'reading'; skillName: string; progress: RunProgress }
  // `progress` stands until the running task reports its own.
  | { status: 'analyzing'; skillName: string; scope: Scope; progress: RunProgress | null }
  | ({ status: 'done' } & TabResult)
  | { status: 'cancelled' }
  | { status: 'failed'; message: string };

const subscribe = (listener: () => void) => analysisRunner.subscribe(listener);
const getRunning = () => analysisRunner.current;
const hasPermission = (originPattern: string) => browser.permissions.contains({ origins: [originPattern] });

/** Parts of a skill that this version cannot run yet; the skill runs its analysis and says so. */
const LATER: Partial<Record<Capability, string>> = { 'cover-letter': 'a cover letter', text: 'a text' };

const canRun = (skill: Skill) => skill.capabilities.includes('analyze') || skill.capabilities.includes('cv');
const writesCv = (skill: Skill) => skill.capabilities.includes('cv');

const HINTS = {
  page: 'Select text on the page to run on it instead.',
  selection: 'Clear the selection to run on the whole page.',
} as const;

/**
 * Step 1, the skills, and step 2, the result (docs/design/side-panel.md). A skill reads the page when
 * it starts: the selection when there is one, else the whole page. With About me or criteria a skill
 * with `analyze` checks fit under the skill's instruction, otherwise it reads the job's requirements;
 * a skill with `cv` then tailors one of its CVs to the job. The work runs in the panel-wide runner,
 * so leaving this tab does not stop it; coming back joins it or shows its result.
 */
export function JobAnalysis(props: {
  /** The active tab when it can be read, else null. */
  tabId: number | null;
  /** Text is selected on the page, as far as the panel can tell. */
  selected: boolean;
  /** The tab cannot be read until the user clicks the icon: the skills are dimmed. */
  noAccess: boolean;
  ready: ReadyModels | null;
  userContext: UserContext | null;
  skills: Skill[] | null;
  /** Null while it is read or when it cannot be read: skills that write a CV wait for it. */
  library: DocumentLibrary | null;
  /** Shows the settings in the panel, on the given tab. */
  onOpenSettings: (tab: SettingsTab) => void;
}) {
  const { tabId, selected, noAccess, ready, userContext, skills, library, onOpenSettings } = props;
  const [state, setState] = useState<AnalysisState>({ status: 'idle' });

  const running = useSyncExternalStore(subscribe, getRunning);
  const ownRunning = running !== null && running.meta.tabId === tabId ? running : null;
  const busyElsewhere = running !== null && ownRunning === null;

  const follow = async (
    promise: Promise<{ value: PanelResult; reused: boolean }>,
    meta: AnalysisMeta,
    skill: Skill | null,
    visit: number | null,
  ) => {
    try {
      const { value, reused } = await promise;
      const done: TabResult = {
        skill,
        result: value,
        durationMs: reused ? null : performance.now() - meta.startedAt,
        scope: meta.scope,
        capture: meta.capture,
        cvDraft: null,
      };
      // Kept even when the user left the tab meanwhile; a joined run was kept by the one that started it.
      if (visit !== null) tabResults.set(meta.tabId, visit, done);
      setState({ status: 'done', ...done });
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

  /** The user's context for a skill: About me with the lines of the skill's materials after it (ADR 0009). */
  const contextFor = (skill: Skill): UserContext | null =>
    userContext === null
      ? null
      : {
          ...userContext,
          aboutMe: factsWithMaterials(userContext.aboutMe, library === null ? [] : skillMaterials(skill, library)),
        };

  // Without facts or criteria, or without `analyze`, there is nothing to check: read the requirements.
  const kindOf = (skill: Skill): Kind => {
    const context = contextFor(skill);
    const profile = context !== null && (aboutMeFacts(context.aboutMe).length > 0 || context.criteria.length > 0);
    return profile && skill.capabilities.includes('analyze') ? 'fit' : 'extraction';
  };

  const fitInput = (capture: PageCapture, models: ReadyModels['models'], skill: Skill, context: UserContext) => ({
    capture,
    models,
    context,
    skillInstruction: skill.instruction,
    describeModel: modelLabel,
  });

  /** The key of a skill's run on this text; the CV part adds to the key of the analysis. */
  const runKey = (capture: PageCapture, models: ReadyModels['models'], skill: Skill, fileId: string | null): string => {
    const context = contextFor(skill);
    const analysis =
      kindOf(skill) === 'fit' && context !== null
        ? fitKey(fitInput(capture, models, skill, context))
        : extractionKey(capture, modelChoiceKey(models['job-analyzer.extract']));
    if (!writesCv(skill) || library === null) return analysis;
    return cvRunKey(analysis, {
      skill,
      library,
      aboutMe: context?.aboutMe ?? '',
      model: models['cv-builder.tailor'],
      fileId,
    });
  };

  // Back on this tab: join the skill that is still running for it, or show its last result.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `follow` only sets state; this runs once per tab, as the panel keys this view by tab.
  useEffect(() => {
    if (ownRunning) {
      setState({ status: 'analyzing', skillName: ownRunning.meta.skillName, scope: ownRunning.meta.scope, progress: null });
      void follow(ownRunning.promise, ownRunning.meta, null, null);
      return;
    }
    const earlier = tabId === null ? undefined : tabResults.get(tabId);
    if (earlier) setState({ status: 'done', ...earlier, durationMs: null });
  }, []);

  const run = async (
    { models, providers }: ReadyModels,
    tab: number,
    skill: Skill,
    fileId: string | null,
    again: SkillInput | null,
  ) => {
    const visit = tabResults.visit(tab);
    const kind = kindOf(skill);
    const context = contextFor(skill);
    const plan: RunPlan = {
      analysisSteps: kind === 'fit' && context !== null ? fitStepCount(context) : 1,
      cv: writesCv(skill) && library !== null,
    };
    let input = again;
    if (input === null) {
      setState({ status: 'reading', skillName: skill.name, progress: runProgress(plan, { phase: 'read' }) });
      try {
        input = await readForSkill();
      } catch (error) {
        if (!(error instanceof PageReadError)) throw error;
        // DevTools of this panel only; nothing is sent anywhere.
        console.error(error);
        setState({ status: 'failed', message: error.message });
        return;
      }
    }
    const { scope, capture } = input;
    if (capture.blocks.length === 0) {
      setState({ status: 'failed', message: 'This page has no readable text to analyze.' });
      return;
    }

    const generator = (choice: ModelChoice) => generateFor(choice, buildProviders(providers));
    setState({
      status: 'analyzing',
      skillName: skill.name,
      scope,
      progress: runProgress(plan, { phase: 'analysis', step: 0, text: 'starting' }),
    });
    const startedAt = performance.now();
    const meta: AnalysisMeta = { tabId: tab, kind, skillName: skill.name, scope, capture, startedAt };
    const extract = models['job-analyzer.extract'];
    const tailor = models['cv-builder.tailor'];

    const analyse = async (signal: AbortSignal, setProgress: (progress: RunProgress) => void): Promise<AnalysisResult> => {
      if (kind === 'fit' && context !== null) {
        await checkProviderAccess(Object.values(models), providers, hasPermission);
        return {
          kind: 'fit',
          report: await checkFit(generator, fitStages, fitInput(capture, models, skill, context), signal, (step) =>
            setProgress(runProgress(plan, { phase: 'analysis', step: step.step, text: step.text })),
          ),
        };
      }
      setProgress(runProgress(plan, { phase: 'analysis', step: 0, text: `reading the job · ${modelLabel(extract)}` }));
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
      setProgress: (progress: RunProgress) => void,
    ): Promise<CvResult | null> => {
      if (!writesCv(skill) || library === null) return null;
      const verdict = analysis.kind === 'fit' ? (analysis.report.verdict?.verdict ?? null) : null;
      const reason = cvSkipReason(skill, verdict);
      if (reason !== null) return { status: 'skipped', reason };
      const extraction = analysis.kind === 'fit' ? analysis.report.extraction : analysis.extraction;
      setProgress(runProgress(plan, { phase: 'cv', text: `writing the CV · ${modelLabel(tailor)}` }));
      const { outcome, usage } = await writeCv(
        generator(tailor),
        tailoredCvs,
        { skill, library, extraction, aboutMe: context?.aboutMe ?? '', model: tailor, fileId },
        signal,
      );
      return { ...outcome, usage };
    };

    await follow(
      analysisRunner.run(
        runKey(capture, models, skill, fileId),
        async (signal, setProgress) => {
          const analysis = await analyse(signal, setProgress);
          return { ...analysis, cv: await writeTheCv(analysis, signal, setProgress) };
        },
        meta,
      ),
      meta,
      skill,
      visit,
    );
  };

  const working = state.status === 'reading' || state.status === 'analyzing';
  const cannotStart = ready === null || tabId === null || busyElsewhere || working;
  /** Runs a skill; `again` is the text of the shown result, to tailor another CV for the same job. */
  const start = (skill: Skill, fileId: string | null = null, again: SkillInput | null = null) => {
    if (ready !== null && tabId !== null) void run(ready, tabId, skill, fileId, again);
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
    <>
      <section className={noAccess ? 'skills skills-locked' : 'skills'} aria-label="Run a skill" aria-disabled={noAccess}>
        <h2 className="zone-label">Run a skill</h2>
        {/* What a skill will read: a sentence, not a control, since the selection on the page decides it. */}
        <div className="scope" role="status">
          <p className="scope-line">
            Runs on{' '}
            <strong className={selected ? 'scope-value scope-selected' : 'scope-value'}>
              {selected ? 'the selected text' : 'the whole page'}
            </strong>
          </p>
          <small className="scope-hint">{selected ? HINTS.selection : HINTS.page}</small>
        </div>
        {skills?.length === 0 && (
          <p>
            No skills yet.{' '}
            <button type="button" className="link" onClick={() => onOpenSettings('skills')}>
              Add one in settings
            </button>
          </p>
        )}
        <div className="skill-list">
          {skills?.map((skill) => (
            <Tooltip key={skill.id} text={blocked(skill) ?? skillLine(skill.capabilities)}>
              <button
                type="button"
                className="skill"
                onClick={() => start(skill)}
                disabled={cannotStart || blocked(skill) !== null}
              >
                <svg width="10" height="12" viewBox="0 0 10 12" aria-hidden="true">
                  <path d="M1.5 1.6v8.8a.8.8 0 0 0 1.2.7l6.6-4.4a.8.8 0 0 0 0-1.4L2.7.9a.8.8 0 0 0-1.2.7z" fill="currentColor" />
                </svg>
                {skill.name}
              </button>
            </Tooltip>
          ))}
        </div>
        {!hasProfile && userContext !== null && (
          <p className="note">
            Without About me or criteria a skill only reads the job's requirements. Add them in settings to check fit.
          </p>
        )}
        {busyElsewhere && (
          <p role="status" className="note">
            Another skill is running in this panel.{' '}
            <button type="button" className="link" onClick={() => analysisRunner.cancel()}>
              Cancel it
            </button>
          </p>
        )}
      </section>

      <section className="result" aria-label="Result">
        {state.status === 'idle' && (
          <TimelineStep mark="idle" title={<span className="placeholder">Results will appear here</span>} last />
        )}
        {/* One element for both, so that the ring keeps filling from reading the page on. */}
        {(state.status === 'reading' || state.status === 'analyzing') && (
          <TimelineStep
            mark="cue"
            title={
              state.status === 'reading'
                ? 'Reading the page…'
                : state.scope === 'selection'
                  ? 'Read the selection'
                  : 'Read the whole page'
            }
            last
          >
            <RunStatus progress={(state.status === 'analyzing' && ownRunning?.progress) || state.progress}>
              {state.skillName}
              {state.status === 'analyzing' &&
                `${ownRunning?.progress ? ` · ${ownRunning.progress.text}` : ''}… This can take a few minutes; you can switch tabs meanwhile.`}
            </RunStatus>
            {state.status === 'analyzing' && (
              <button type="button" className="link" onClick={() => analysisRunner.cancel()}>
                Cancel
              </button>
            )}
          </TimelineStep>
        )}
        {state.status === 'cancelled' && (
          <TimelineStep mark="idle" title="Cancelled" last>
            <p className="note" role="status">
              Nothing was kept from this run. Run a skill again when you are ready.
            </p>
          </TimelineStep>
        )}
        {state.status === 'failed' && (
          <TimelineStep mark="idle" title="The skill did not finish" last>
            <p className="note" role="alert">
              {state.message}
            </p>
          </TimelineStep>
        )}
        {state.status === 'done' && (
          <>
            <TimelineStep mark="fits" title={state.scope === 'selection' ? 'Read the selection' : 'Read the whole page'}>
              <Subject
                extraction={state.result.kind === 'fit' ? state.result.report.extraction : state.result.extraction}
                capture={state.capture}
              />
            </TimelineStep>
            {state.result.kind === 'fit' ? (
              <FitStep report={state.result.report} last={state.result.cv === null} />
            ) : (
              <JobStep extraction={state.result.extraction} last={state.result.cv === null} />
            )}
            {state.result.cv !== null && (
              <CvStep
                cv={state.result.cv}
                company={
                  (state.result.kind === 'fit' ? state.result.report.extraction : state.result.extraction).company?.text ?? null
                }
                busy={cannotStart || state.skill === null}
                draft={state.cvDraft}
                onDraft={(cvDraft) => {
                  setState((shown) => (shown.status === 'done' ? { ...shown, cvDraft } : shown));
                  // Kept for this tab, so the edits are still there when the user comes back to it.
                  if (tabId !== null) tabResults.update(tabId, (kept) => ({ ...kept, cvDraft }));
                }}
                onChoose={(fileId) => {
                  if (state.skill !== null) start(state.skill, fileId, { scope: state.scope, capture: state.capture });
                }}
                last
              />
            )}
            {state.skill !== null && <LaterParts skill={state.skill} />}
            <details className="details">
              <summary>Details</summary>
              <p>
                <small>
                  {state.skill?.name ?? 'Earlier result'} ·{' '}
                  {state.durationMs === null
                    ? 'from earlier in this session'
                    : `done in ${(state.durationMs / 1000).toFixed(1)} s`}
                </small>
              </p>
              <UsageView
                usage={[
                  ...(state.result.kind === 'fit' ? state.result.report.usage : state.result.usage),
                  ...(state.result.cv?.status === 'written' ? [state.result.cv.usage] : []),
                ]}
                earlierRun={state.durationMs === null}
              />
              <CapturedText scope={state.scope} capture={state.capture} />
            </details>
          </>
        )}
      </section>
    </>
  );
}

/** What else the skill is set to do; this version runs its analysis and its CV. */
function LaterParts(props: { skill: Skill }) {
  const later = props.skill.capabilities.flatMap((capability) => LATER[capability] ?? []);
  if (later.length === 0) return null;
  return <p role="note">This skill also writes {later.join(', ')}. That part comes in a next version; the rest above is done.</p>;
}

/** The text the skill read, to check what the model was given. */
function CapturedText(props: SkillInput) {
  const { scope, capture } = props;
  return (
    <details>
      <summary>
        {scope === 'selection' ? 'Selected text' : 'Captured text'} · {capture.blocks.length}{' '}
        {capture.blocks.length === 1 ? 'block' : 'blocks'}
        {capture.truncated && ', cut to fit the limit'}
      </summary>
      <ol>
        {capture.blocks.map((block) => (
          <li key={block.id}>
            <small>
              {block.id} · {block.kind}
            </small>{' '}
            {block.text}
          </li>
        ))}
      </ol>
    </details>
  );
}

/** Without About me or criteria there is no fit to check: the step shows what the job asks for. */
function JobStep(props: { extraction: JobExtraction; last: boolean }) {
  const { extraction, last } = props;
  const count = extraction.requirements.length;
  return (
    <TimelineStep mark="idle" title="Job" last={last}>
      <p className="note">
        {count} {count === 1 ? 'requirement' : 'requirements'} read. Add About me or criteria in settings to check fit.
      </p>
      <details className="details">
        <summary>Job details</summary>
        <ExtractionView extraction={extraction} />
      </details>
    </TimelineStep>
  );
}
