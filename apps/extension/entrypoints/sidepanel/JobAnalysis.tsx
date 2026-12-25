import { type ReactNode, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { factsWithMaterials, skillMaterials } from '@/utils/materials';
import type { PanelView } from '@/utils/panel-view';
import {
  MAX_SKILLS,
  modelChoiceKey,
  skillIcon,
  type DocumentLibrary,
  type FormCard,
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
  writtenLetters,
  writtenTexts,
  type AnalysisMeta,
  type AnalysisResult,
  type PanelResult,
  type TabResult,
} from '@/utils/analysis-cache';
import { analysisFailure, noteFailedStep } from '@/utils/analysis-failure';
import { loadFormCard } from '@/utils/form-card';
import { checkedContext, checkFit, fitKey, fitStepCount } from '@/utils/check-fit';
import { runProgress, type RunPlan, type RunProgress } from '@/utils/run-progress';
import { skillLine } from '@/utils/skill-line';
import { moveStoredSkill, removeStoredSkill, skillProblems } from '@/utils/skills';
import { meter, runLine, type StageUsage } from '@/utils/usage';
import { cvRunKey, cvSkipReason, writeCv, type CvResult } from '@/utils/write-cv';
import { letterRunKey, letterSkipReason, localDate, writeJobLetter, type LetterResult } from '@/utils/write-letter';
import { textRunKey, textSkipReason, writeJobText, type TextResult } from '@/utils/write-text';
import { generateFor } from '@sabiobra/llm';
import { draftFactNotes } from '@sabiobra/cv-builder';
import { answerForm, rewriteAnswer } from '@sabiobra/text-writer';
import { loadFormInstruction } from '@/utils/form-instruction';
import { addToBackground } from '@/utils/form-rewrite';
import { attachChoices, type CvChoice, cvSkills } from '@/utils/form-attach';
import {
  contextAge,
  type CurrentJob,
  currentJobOf,
  jobForForm,
  jobParts,
  pageTextKept,
  saveCurrentJob,
  updateCurrentJob,
} from '@/utils/current-job';
import { useCurrentJob } from '@/hooks/use-current-job';
import { cvFileName } from '@/utils/cv-file-name';
import { buildProviders, checkProviderAccess, modelLabel } from '@/utils/providers';
import type { ReadyModels } from '@/hooks/use-ready-models';
import { CvStep } from './CvStep';
import { ExtractionView } from './ExtractionView';
import { type AnswerQuestions, FormFill, type RewriteAnswer } from './FormFill';
import { FitStep } from './FitStep';
import { LetterStep } from './LetterStep';
import { TextStep } from './TextStep';
import { RunStatus, TimelineStep } from './Timeline';
import { UsageView } from './UsageView';
import { PageReadError, readForSkill } from './read-page';
import { GripIcon } from '@/components/GripIcon';
import { PencilIcon, TrashIcon } from '@/components/RowIcons';
import { SkillIcon } from '@/components/SkillIcon';
import { DownloadIcon, renderCvPdf, savePdf } from './DocumentLines';
import { Tooltip } from '@/components/Tooltip';
import { useDragOrder } from '@/hooks/use-drag-order';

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

const writesCv = (skill: Skill) => skill.capabilities.includes('cv');
const writesLetter = (skill: Skill) => skill.capabilities.includes('cover-letter');
const writesText = (skill: Skill) => skill.capabilities.includes('text');

/**
 * Step 1, the skills, and step 2, the result (docs/design/side-panel.md). A skill reads the page when
 * it starts: the selection when there is one, else the whole page. With About me or criteria a skill
 * with `analyze` checks fit under the skill's instruction, otherwise it reads the job's requirements;
 * a skill with `cv` then tailors one of its CVs to the job, `cover-letter` writes a letter from its
 * sample letter and `text` writes a text. The work runs in the panel-wide runner,
 * so leaving this tab does not stop it; coming back joins it or shows its result.
 */
export function JobAnalysis(props: {
  /** The active tab when it can be read, else null. */
  tabId: number | null;
  ready: ReadyModels | null;
  userContext: UserContext | null;
  skills: Skill[] | null;
  /** Null while it is read or when it cannot be read: skills that write a CV wait for it. */
  library: DocumentLibrary | null;
  /** Shows a tab of the panel, or a skill's screen: the skill with its ID, a new one with null. */
  onOpen: (view: PanelView, skillId?: string | null) => void;
  /** The footer's place for the skills' dock, while Run shows; null hides the dock. */
  dockSlot?: HTMLElement | null;
}) {
  const { tabId, ready, userContext, skills, library, onOpen, dockSlot = null } = props;
  const [state, setState] = useState<AnalysisState>({ status: 'idle' });
  /** The skill whose row asks whether to delete it. */
  const [deleting, setDeleting] = useState<string | null>(null);
  /** The dock under a result shows every skill in full. */
  const [dockOpen, setDockOpen] = useState(false);
  // Autofill shows in place of the result while open; each read of the form has its own number.
  const [formRun, setFormRun] = useState<number | null>(null);
  // A run or a form started from the full list closes it, so the result shows.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new run or form closes it.
  useEffect(() => setDockOpen(false), [state.status, formRun]);
  const currentJob = useCurrentJob();
  /** The user's edits reach the current job when the shown result is it. */
  const keepInJob = (change: (result: TabResult) => TabResult) => {
    if (state.status === 'done' && state.jobId !== undefined) void updateCurrentJob(browser.storage.local, state.jobId, change);
  };
  /** The edits reach this tab's result only when the shown result is it, not a job opened from elsewhere. */
  const keepForTab = (change: (result: TabResult) => TabResult) => {
    if (tabId === null || state.status !== 'done') return;
    if (tabResults.get(tabId)?.jobId === state.jobId) tabResults.update(tabId, change);
  };
  const openJob = (job: CurrentJob) => {
    setFormRun(null);
    setReviewing(false);
    setState({ status: 'done', ...job.result, jobId: job.id });
  };
  // The form applies to the current job unless the user said it does not; a new read of the form asks again.
  const [formJobOff, setFormJobOff] = useState(false);
  const formJob = formJobOff ? null : (currentJob ?? null);
  const job = useMemo(() => (formJob === null ? null : jobForForm(formJob)), [formJob]);
  const readForm = (withJob = true) => {
    setFormJobOff(!withJob);
    setReviewing(false);
    setFormRun((run) => (run ?? 0) + 1);
  };
  /** The result shown over the form, which stays as it is underneath for "Back to the form". */
  const [reviewing, setReviewing] = useState(false);
  /** Runs only the CV step of a skill for the current job, from the form; gives the new CV's file name. */
  const tailorForForm = async (skillId: string, signal: AbortSignal): Promise<string> => {
    const skill = skills?.find((each) => each.id === skillId);
    if (ready === null || library === null || formJob === null || skill === undefined) throw new Error('Nothing to tailor');
    const model = ready.models['cv-builder.tailor'];
    await checkProviderAccess([model], ready.providers, hasPermission);
    const { result } = formJob.result;
    const extraction = result.kind === 'fit' ? result.report.extraction : result.extraction;
    const { outcome, usage } = await writeCv(
      generateFor(model, buildProviders(ready.providers)),
      tailoredCvs,
      { skill, library, extraction, aboutMe: contextFor(skill)?.aboutMe ?? '', model, fileId: null },
      signal,
    );
    const done: TabResult = { ...formJob.result, skill, result: { ...result, cv: { ...outcome, usage } }, cvDraft: null };
    await saveCurrentJob(browser.storage.local, { ...formJob, result: done });
    return cvName(skills, skill, outcome.fileName, result);
  };
  // The form's questions go to the user's model with Background and the instruction for forms (ADR 0010).
  const aboutMe = userContext?.aboutMe ?? '';
  const answerQuestions = useMemo<AnswerQuestions | null>(() => {
    if (ready === null) return null;
    const model = ready.models['text-writer.form'];
    return async (questions, signal) => {
      await checkProviderAccess([model], ready.providers, hasPermission);
      const instruction = await loadFormInstruction(browser.storage.local);
      // Their names and types go to the model; code types the values of the ones it points to.
      const card = await loadFormCard(browser.storage.local);
      const savedFields = card.status === 'loaded' ? card.fields : [];
      const generate = generateFor(model, buildProviders(ready.providers));
      return answerForm(generate, { questions, aboutMe, instruction, page: null, job, savedFields }, model.model, signal);
    };
  }, [ready, aboutMe, job]);
  const rewrite = useMemo<RewriteAnswer | null>(() => {
    if (ready === null) return null;
    const model = ready.models['text-writer.form'];
    return async ({ question, current, note, addToBackground: add }, signal) => {
      await checkProviderAccess([model], ready.providers, hasPermission);
      const instruction = await loadFormInstruction(browser.storage.local);
      const generate = generateFor(model, buildProviders(ready.providers));
      const rewritten = await rewriteAnswer(
        generate,
        { question, current, note, aboutMe, instruction, page: null, job },
        model.model,
        signal,
      );
      if (!add || rewritten.noteFact === null) return { ...rewritten, added: false };
      await addToBackground(browser.storage.local, rewritten.noteFact);
      return { ...rewritten, added: true };
    };
  }, [ready, aboutMe, job]);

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
        letterDraft: null,
        textDraft: null,
      };
      // The job the user works on now, for the form and other pages; a joined run was saved by the one that started it.
      if (visit !== null) {
        const job = currentJobOf(new Date(), done);
        done.jobId = job.id;
        void saveCurrentJob(browser.storage.local, job);
      }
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

  const hasProfile =
    userContext !== null &&
    (aboutMeFacts(userContext.aboutMe).length > 0 ||
      (skills ?? []).some((skill) => checkedContext({ ...userContext, criteria: skill.criteria }).criteria.length > 0));

  /**
   * The user's context for a skill: About me with the lines of the skill's materials after it (ADR 0009),
   * and the skill's own criteria (ADR 0011).
   */
  const contextFor = (skill: Skill): UserContext | null =>
    userContext === null
      ? null
      : {
          ...userContext,
          aboutMe: factsWithMaterials(userContext.aboutMe, library === null ? [] : skillMaterials(skill, library)),
          criteria: skill.criteria,
        };

  // Without facts or criteria, or without `analyze`, there is nothing to check: read the requirements.
  const kindOf = (skill: Skill): Kind => {
    const context = contextFor(skill);
    const profile = context !== null && (aboutMeFacts(context.aboutMe).length > 0 || checkedContext(context).criteria.length > 0);
    return profile && skill.capabilities.includes('analyze') ? 'fit' : 'extraction';
  };

  const fitInput = (capture: PageCapture, models: ReadyModels['models'], skill: Skill, context: UserContext) => ({
    capture,
    models,
    context,
    skillInstruction: skill.instruction,
    describeModel: modelLabel,
  });

  /** The key of a skill's run on this text; the CV, the letter and the text parts add to the key of the analysis. */
  const runKey = (
    capture: PageCapture,
    models: ReadyModels['models'],
    skill: Skill,
    fileId: string | null,
    today: string,
    card: FormCard | null,
  ): string => {
    const context = contextFor(skill);
    const aboutMe = context?.aboutMe ?? '';
    const analysis =
      kindOf(skill) === 'fit' && context !== null
        ? fitKey(fitInput(capture, models, skill, context))
        : extractionKey(capture, modelChoiceKey(models['job-analyzer.extract']));
    const withCv =
      writesCv(skill) && library !== null
        ? cvRunKey(analysis, { skill, library, aboutMe, model: models['cv-builder.tailor'], fileId })
        : analysis;
    const withLetter =
      writesLetter(skill) && library !== null
        ? letterRunKey(withCv, { skill, library, aboutMe, model: models['text-writer.letter'], today, card })
        : withCv;
    return writesText(skill) ? textRunKey(withLetter, { skill, aboutMe, model: models['text-writer.write'] }) : withLetter;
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
    // For the header of a letter without a PDF sample; it is never sent to the model.
    const loadedCard = writesLetter(skill) ? await loadFormCard(browser.storage.local) : null;
    const card = loadedCard?.status === 'loaded' ? loadedCard.card : null;
    const kind = kindOf(skill);
    const context = contextFor(skill);
    const plan: RunPlan = {
      analysisSteps: kind === 'fit' && context !== null ? fitStepCount(context) : 1,
      cv: writesCv(skill) && library !== null,
      letter: writesLetter(skill) && library !== null,
      text: writesText(skill),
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
    const letterModel = models['text-writer.letter'];
    const textModel = models['text-writer.write'];
    const today = localDate(new Date());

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
      await checkProviderAccess(
        [
          extract,
          ...(writesCv(skill) ? [tailor] : []),
          ...(writesLetter(skill) ? [letterModel] : []),
          ...(writesText(skill) ? [textModel] : []),
        ],
        providers,
        hasPermission,
      );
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

    const writeTheLetter = async (
      analysis: AnalysisResult,
      signal: AbortSignal,
      setProgress: (progress: RunProgress) => void,
    ): Promise<LetterResult | null> => {
      if (!writesLetter(skill) || library === null) return null;
      const verdict = analysis.kind === 'fit' ? (analysis.report.verdict?.verdict ?? null) : null;
      const reason = letterSkipReason(skill, verdict);
      if (reason !== null) return { status: 'skipped', reason };
      const extraction = analysis.kind === 'fit' ? analysis.report.extraction : analysis.extraction;
      setProgress(runProgress(plan, { phase: 'letter', text: `writing the cover letter · ${modelLabel(letterModel)}` }));
      const { outcome, usage } = await writeJobLetter(
        generator(letterModel),
        writtenLetters,
        { skill, library, extraction, capture, aboutMe: context?.aboutMe ?? '', model: letterModel, today, card },
        signal,
      );
      return { ...outcome, usage };
    };

    const writeTheText = async (
      analysis: AnalysisResult,
      signal: AbortSignal,
      setProgress: (progress: RunProgress) => void,
    ): Promise<TextResult | null> => {
      if (!writesText(skill)) return null;
      const verdict = analysis.kind === 'fit' ? (analysis.report.verdict?.verdict ?? null) : null;
      const reason = textSkipReason(skill, verdict);
      if (reason !== null) return { status: 'skipped', reason };
      const extraction = analysis.kind === 'fit' ? analysis.report.extraction : analysis.extraction;
      setProgress(runProgress(plan, { phase: 'text', text: `writing the text · ${modelLabel(textModel)}` }));
      const { written, usage, factsOpen } = await writeJobText(
        generator(textModel),
        writtenTexts,
        { skill, extraction, capture, aboutMe: context?.aboutMe ?? '', model: textModel },
        signal,
      );
      return { status: 'written', written, usage, factsOpen };
    };

    await follow(
      analysisRunner.run(
        runKey(capture, models, skill, fileId, today, card),
        async (signal, report) => {
          // The step shown last is the one that failed: it goes to the console with the error code.
          let step = 'starting';
          const setProgress = (progress: RunProgress) => {
            step = progress.text;
            report(progress);
          };
          try {
            const analysis = await analyse(signal, setProgress);
            const cv = await writeTheCv(analysis, signal, setProgress);
            const letter = await writeTheLetter(analysis, signal, setProgress);
            return { ...analysis, cv, letter, text: await writeTheText(analysis, signal, setProgress) };
          } catch (error) {
            noteFailedStep(error, step);
            throw error;
          }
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
    setFormRun(null);
    setReviewing(false);
    if (ready !== null && tabId !== null) void run(ready, tabId, skill, fileId, again);
  };
  // A move here is saved over the saved skills, not over an unsaved edit on a skill's screen.
  const order = useDragOrder(
    skills?.map((skill) => skill.id) ?? [],
    (id, index) => {
      void moveStoredSkill(browser.storage.local, id, index);
    },
    { byHandle: true },
  );
  /** Why a skill cannot start: a CV or letter skill needs the library and its files in it; null when it can. */
  const blocked = (skill: Skill): string | null => {
    if (!writesCv(skill) && !writesLetter(skill)) return null;
    if (library === null) return 'The library cannot be read yet.';
    const problems = skillProblems(skill, library);
    return problems.length > 0 ? problems.join(' ') : null;
  };

  // Layout A of the Run tab (asked 2026-12-25): once a run, a result or a form shows, it comes first
  // and the skills move to a dock at the bottom, one tap away; before that, the skills fill the tab.
  const resultFirst = state.status !== 'idle' || formRun !== null;
  const runFromDock = (skill: Skill) => {
    setDockOpen(false);
    if (blocked(skill) === null) start(skill);
    else onOpen('skill', skill.id);
  };
  const skillsZone = (
    <section className="skills" aria-label="Run a skill">
      {/* The action first: the label sits close to its buttons. */}
      <div className="skills-main">
        <div className="zone-head">
          <h2 className="zone-label">Run a skill</h2>
          {skills !== null && skills.length > 0 && (
            <Tooltip text={skills.length >= MAX_SKILLS ? `${MAX_SKILLS} skills at most: delete one first.` : null}>
              <button
                type="button"
                className="link zone-link"
                onClick={() => onOpen('skill', null)}
                disabled={skills.length >= MAX_SKILLS}
              >
                + New skill
              </button>
            </Tooltip>
          )}
        </div>
        {skills?.length === 0 && (
          <p>
            No skills yet.{' '}
            <button type="button" className="link" onClick={() => onOpen('skill', null)}>
              Add a skill
            </button>
          </p>
        )}
        {skills !== null && skills.length > 0 && (
          <ol className="skill-list" aria-label="Skills">
            {skills.map((skill, index) => {
              const problem = blocked(skill);
              return (
                <li
                  key={skill.id}
                  className={['skill-item', problem !== null && 'skill-blocked', ...order.classes(skill.id, index)]
                    .filter(Boolean)
                    .join(' ')}
                  {...order.item(skill.id, index, skill.name)}
                >
                  {deleting === skill.id ? (
                    // Asked in the row: the panel has no window.confirm.
                    <div className="skill-question" role="alertdialog" aria-label={`Delete skill "${skill.name}"`}>
                      <span>Delete "{skill.name}"? The library files stay.</span>
                      <button
                        type="button"
                        className="site-button site-allow skill-question-delete"
                        onClick={() => {
                          setDeleting(null);
                          void removeStoredSkill(browser.storage.local, skill.id);
                        }}
                      >
                        Delete
                      </button>
                      <button type="button" className="link" onClick={() => setDeleting(null)}>
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <>
                      {/* A skill that cannot run opens its screen instead, to fix it there. */}
                      <button
                        type="button"
                        className="skill"
                        onClick={() => (problem === null ? start(skill) : onOpen('skill', skill.id))}
                        disabled={problem === null && cannotStart}
                      >
                        <span className="skill-tile">
                          <SkillIcon icon={skillIcon(skill)} />
                        </span>
                        <span className="skill-text">
                          <span className="skill-name">{skill.name}</span>
                          <small className="skill-steps">
                            {problem === null ? skillLine(skill.capabilities) : `${problem} Click to fix it.`}
                          </small>
                        </span>
                      </button>
                      <button
                        type="button"
                        className="skill-edit"
                        aria-label={`Edit skill "${skill.name}"`}
                        onClick={() => onOpen('skill', skill.id)}
                      >
                        <PencilIcon />
                      </button>
                      <button
                        type="button"
                        className="skill-edit skill-delete"
                        aria-label={`Delete skill "${skill.name}"`}
                        onClick={() => setDeleting(skill.id)}
                      >
                        <TrashIcon />
                      </button>
                      {skills.length > 1 && (
                        // The row drags only by its dots, since a click on the row runs the skill.
                        <button
                          type="button"
                          className="skill-handle"
                          aria-label={`Move skill "${skill.name}": drag the dots, or press the up or down arrow`}
                          {...order.handle(skill.id, index)}
                        >
                          <GripIcon size={1.4} />
                        </button>
                      )}
                    </>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </div>
      {/*
       * Autofill is not a skill: no model, only Autofill data (PROJECT.md §10.6). It sits last, like
       * a skill to the user (asked 2026-12-25), but fixed: no drag, no delete; the pencil opens Profile.
       */}
      <div className="skill-item skill-fixed">
        <button type="button" className="skill" disabled={tabId === null || working || busyElsewhere} onClick={() => readForm()}>
          <span className="skill-tile">
            <FormIcon size={18} />
          </span>
          <span className="skill-text">
            <span className="skill-name">Fill form</span>
            <small className="skill-steps">From Autofill data · no model</small>
          </span>
        </button>
        <button type="button" className="skill-edit" aria-label="Edit Autofill data" onClick={() => onOpen('profile')}>
          <PencilIcon />
        </button>
      </div>
      {!hasProfile && userContext !== null && (
        <p className="note">
          Without a background or criteria a skill only reads the job's requirements. Add a background in Profile, or criteria to
          a skill, to check fit.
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
  );

  return (
    <>
      {currentJob && (
        <JobLine
          job={currentJob}
          cv={tailoredCv(currentJob.result, skills)}
          shown={state.status === 'done' && state.jobId === currentJob.id && formRun === null}
          onOpen={() => openJob(currentJob)}
          onClear={() => void saveCurrentJob(browser.storage.local, null)}
        />
      )}
      {!resultFirst && skillsZone}

      {formRun !== null && tabId !== null && (
        <section className="result" aria-label="Form" hidden={reviewing}>
          <FormFill
            key={formRun}
            tabId={tabId}
            answerQuestions={answerQuestions}
            rewrite={rewrite}
            cvChoices={attachChoices(formJob === null ? null : tailoredCv(formJob.result, skills), library)}
            tailoring={{
              skills: cvSkills(skills ?? [], currentJob?.result.skill?.id ?? null),
              run: formJob === null || library === null ? null : tailorForForm,
              onReview: () => {
                if (formJob === null) return;
                setState({ status: 'done', ...formJob.result, jobId: formJob.id });
                setReviewing(true);
              },
              onMakeSkill: () => onOpen('skill', null),
            }}
            job={formJob === null ? null : formJob.label}
            onNotThisJob={() => readForm(false)}
            onReadAgain={() => readForm(!formJobOff)}
          />
        </section>
      )}
      {/* Hidden while the form is shown; running a skill closes the form. */}
      {/* Nothing before the first run: the skills alone fill the tab (asked 2026-12-25). */}
      <section className="result" aria-label="Result" hidden={state.status === 'idle' || (formRun !== null && !reviewing)}>
        {reviewing && (
          <p className="note">
            <button type="button" className="link" onClick={() => setReviewing(false)}>
              ← Back to the form
            </button>
          </p>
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
            {/* No "Read the page" step: it only repeated the job the header already names. */}
            {/* A cut page may have lost requirements at its end, so the result says so where it is read. */}
            {state.capture.truncated && (
              <p className="run-line">
                The {state.scope === 'selection' ? 'selection' : 'page'} was longer than the limit; its end was not read.
              </p>
            )}
            {state.result.kind === 'fit' ? (
              <FitStep report={state.result.report} notWritten={notWritten(state.result)} last={onlyAnalysis(state.result)} />
            ) : (
              <JobStep extraction={state.result.extraction} last={onlyAnalysis(state.result)} />
            )}
            {state.result.cv?.status === 'written' && (
              <CvStep
                cv={state.result.cv}
                fileName={cvName(skills, state.skill, state.result.cv.fileName, state.result)}
                // Another file needs the page again, which a saved context does not keep.
                busy={cannotStart || state.skill === null || !pageTextKept(state)}
                draft={state.cvDraft}
                onDraft={(cvDraft) => {
                  setState((shown) => (shown.status === 'done' ? { ...shown, cvDraft } : shown));
                  // Kept for this tab, so the edits are still there when the user comes back to it.
                  keepForTab((kept) => ({ ...kept, cvDraft }));
                  keepInJob((kept) => ({ ...kept, cvDraft }));
                }}
                onChoose={(fileId) => {
                  if (state.skill !== null) start(state.skill, fileId, { scope: state.scope, capture: state.capture });
                }}
                last={written(state.result.letter) === null && written(state.result.text) === null}
              />
            )}
            {written(state.result.letter) !== null && state.result.letter !== null && (
              <LetterStep
                letter={state.result.letter}
                company={company(state.result)}
                draft={state.letterDraft}
                onDraft={(letterDraft) => {
                  setState((shown) => (shown.status === 'done' ? { ...shown, letterDraft } : shown));
                  // Kept for this tab, so the edits are still there when the user comes back to it.
                  keepForTab((kept) => ({ ...kept, letterDraft }));
                  keepInJob((kept) => ({ ...kept, letterDraft }));
                }}
                last={written(state.result.text) === null}
              />
            )}
            {written(state.result.text) !== null && state.result.text !== null && (
              <TextStep
                text={state.result.text}
                draft={state.textDraft}
                onDraft={(textDraft) => {
                  setState((shown) => (shown.status === 'done' ? { ...shown, textDraft } : shown));
                  // Kept for this tab, so the edit is still there when the user comes back to it.
                  keepForTab((kept) => ({ ...kept, textDraft }));
                  keepInJob((kept) => ({ ...kept, textDraft }));
                }}
                last
              />
            )}
            {/* While in development the time and cost of every run stay in view; the stages are in Details. */}
            <p className="run-line">{runLine(runUsage(state.result), state.durationMs)}</p>
            <details className="details">
              <summary>Details</summary>
              <p>
                <small>
                  {state.skill?.name ?? 'Earlier result'} ·{' '}
                  {state.durationMs === null ? 'from earlier' : `done in ${(state.durationMs / 1000).toFixed(1)} s`}
                </small>
              </p>
              <UsageView usage={runUsage(state.result)} earlierRun={state.durationMs === null} />
              <CapturedText scope={state.scope} capture={state.capture} />
            </details>
          </>
        )}
      </section>
      {/* Under a result the skills go to the panel's footer, on its bottom edge. */}
      {resultFirst &&
        dockSlot !== null &&
        createPortal(
          <SkillDock
            skills={skills ?? []}
            open={dockOpen}
            onToggle={() => setDockOpen(!dockOpen)}
            blocked={blocked}
            disabled={cannotStart}
            formDisabled={tabId === null || working || busyElsewhere}
            onRun={runFromDock}
            onForm={() => {
              setDockOpen(false);
              readForm();
            }}
          >
            {skillsZone}
          </SkillDock>,
          dockSlot,
        )}
    </>
  );
}

/** The hiring company, for the file names of the CV and the letter; null when the job does not name it. */
/**
 * The CV tailored in this panel's run, as the user left it, to attach to a form; null without one,
 * or while a changed fact blocks its download (ADR 0007).
 */
function tailoredCv(state: TabResult, skills: readonly Skill[] | null): CvChoice | null {
  const cv = state.result.cv;
  if (cv === null || cv === undefined || cv.status !== 'written') return null;
  const document = state.cvDraft?.document ?? cv.tailored.document;
  if (cv.factsLocked && draftFactNotes(cv.base, cv.violations, document).blocking.length > 0) return null;
  return { fileName: cvName(skills, state.skill, cv.fileName, state.result), document, style: cv.style };
}

/**
 * The job the user works on, under the header on every page: its name, what the skill made for it,
 * a way to open it and one to put it away (docs/design/side-panel.md).
 */
function JobLine(props: {
  job: CurrentJob;
  /** The CV made for the job, ready to download; null without one or while changed facts block it. */
  cv: CvChoice | null;
  shown: boolean;
  onOpen: () => void;
  onClear: () => void;
}) {
  const { job, cv, shown, onOpen, onClear } = props;
  const parts = jobParts(job);
  const [download, setDownload] = useState<'idle' | 'rendering' | 'failed'>('idle');
  const save = async (choice: CvChoice) => {
    setDownload('rendering');
    try {
      savePdf(await renderCvPdf(choice.document, choice.style), choice.fileName);
      setDownload('idle');
    } catch (error) {
      // DevTools of this panel only; the CV stays in the panel.
      console.error(error);
      setDownload('failed');
    }
  };
  return (
    <p className="job-line">
      <span className="job-line-label">Job</span>
      <span className="job-line-name" title={job.url}>
        {job.label}
      </span>
      {parts.length > 0 && <span className="job-line-parts">{parts.join(' · ')} ready</span>}
      <span className="job-line-parts">{contextAge(job.savedAt, new Date())}</span>
      {!shown && (
        <button type="button" className="link" onClick={onOpen}>
          Open
        </button>
      )}
      <button type="button" className="job-line-clear" aria-label="Put this job away" title="Put this job away" onClick={onClear}>
        ×
      </button>
      {cv !== null && (
        <button
          type="button"
          className="link job-line-cv"
          disabled={download === 'rendering'}
          title={`Download ${cv.fileName}`}
          onClick={() => void save(cv)}
        >
          <DownloadIcon />
          {download === 'rendering' ? 'Preparing the PDF…' : cv.fileName}
        </button>
      )}
      {download === 'failed' && (
        <span className="job-line-parts" role="alert">
          The PDF could not be made. Open the job and try again.
        </span>
      )}
    </p>
  );
}

function company(result: PanelResult): string | null {
  return (result.kind === 'fit' ? result.report.extraction : result.extraction).company?.text ?? null;
}

/**
 * The tailored CV's file name, by the skill's own rule when it has one. The rule of the skill as it
 * is now, so a name set after the run applies to a CV already made; the one the run had if it is gone.
 */
function cvName(skills: readonly Skill[] | null, ran: Skill | null, base: string, result: PanelResult): string {
  const skill = skills?.find((each) => each.id === ran?.id) ?? ran;
  const title = (result.kind === 'fit' ? result.report.extraction : result.extraction).title?.text ?? null;
  return cvFileName(skill?.cvFileName, { base, company: company(result), title });
}

/** Only the analysis ran: no CV, letter or text follows it. */
/** A part the skill made; a part it skipped is told in the Fit step instead of a step of its own. */
const written = <T extends { status: string }>(part: T | null) => (part !== null && part.status !== 'skipped' ? part : null);

const onlyAnalysis = (result: PanelResult) =>
  written(result.cv) === null && written(result.letter) === null && written(result.text) === null;

/** The parts the skill did not write because it stops when the job is not a fit. */
function notWritten(result: PanelResult): string[] {
  return [
    ...(result.cv?.status === 'skipped' ? ['CV'] : []),
    ...(result.letter?.status === 'skipped' ? ['cover letter'] : []),
    ...(result.text?.status === 'skipped' ? ['text'] : []),
  ];
}

/** The tokens of every stage of a run: the analysis, then the CV, the letter and the text when written. */
function runUsage(result: PanelResult): StageUsage[] {
  return [
    ...(result.kind === 'fit' ? result.report.usage : result.usage),
    ...(result.cv?.status === 'written' ? [result.cv.usage] : []),
    ...(result.letter?.status === 'written' ? [result.letter.usage] : []),
    ...(result.text?.status === 'written' ? [result.text.usage] : []),
  ];
}

/** The text the skill read, to check what the model was given. */
function CapturedText(props: SkillInput) {
  const { scope, capture } = props;
  if (capture.blocks.length === 0) {
    return (
      <p>
        <small>
          The page text is not kept with a saved job. Run the skill on the page again to see it, or to pick another file.
        </small>
      </p>
    );
  }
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
        {count} {count === 1 ? 'requirement' : 'requirements'} read. Add a background in Profile, or criteria to the skill, to
        check fit.
      </p>
      <details className="details">
        <summary>Job details</summary>
        <ExtractionView extraction={extraction} />
      </details>
    </TimelineStep>
  );
}

function FormIcon(props: { size?: number }) {
  const size = props.size ?? 14;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="4" y="3" width="16" height="18" rx="3" />
      <path d="M8 8h8M8 12h8M8 16h5" />
    </svg>
  );
}

/**
 * Under a result (layout A, 2026-12-25): the skills as a row of tiles at the bottom, a tap runs one,
 * Fill form last; "All skills" opens the full list above the row, with editing and order.
 */
function SkillDock(props: {
  skills: Skill[];
  open: boolean;
  onToggle: () => void;
  blocked: (skill: Skill) => string | null;
  disabled: boolean;
  formDisabled: boolean;
  onRun: (skill: Skill) => void;
  onForm: () => void;
  children: ReactNode;
}) {
  const { skills, open, onToggle, blocked, disabled, formDisabled, onRun, onForm, children } = props;
  return (
    <section className={open ? 'dock dock-open' : 'dock'} aria-label="Skills">
      {open && <div className="dock-full">{children}</div>}
      <div className="dock-row">
        {skills.map((skill) => {
          const problem = blocked(skill);
          return (
            <Tooltip key={skill.id} text={problem === null ? skill.name : `${skill.name}: ${problem}`}>
              <button
                type="button"
                className={problem === null ? 'dock-tile' : 'dock-tile dock-blocked'}
                aria-label={problem === null ? `Run "${skill.name}"` : `Fix "${skill.name}"`}
                onClick={() => onRun(skill)}
                disabled={problem === null && disabled}
              >
                <SkillIcon icon={skillIcon(skill)} />
              </button>
            </Tooltip>
          );
        })}
        <Tooltip text="Fill form">
          <button type="button" className="dock-tile" aria-label="Fill form" onClick={onForm} disabled={formDisabled}>
            <FormIcon size={18} />
          </button>
        </Tooltip>
        <button type="button" className="link dock-all" aria-expanded={open} onClick={onToggle}>
          {open ? 'Hide skills' : 'All skills'}
        </button>
      </div>
    </section>
  );
}
