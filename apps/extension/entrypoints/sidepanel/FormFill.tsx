import { createContext, useContext, useEffect, useRef, useState } from 'react';
import type { FieldOutcome, FormInspection, Skill } from '@sabiobra/contracts';
import type { FormAnswer, FormQuestion, RewrittenAnswer } from '@sabiobra/text-writer';
import { ApprovalError, FillApprovals, type FillBinding } from '@/utils/fill-approval';
import { applyAnswers, formQuestions } from '@/utils/form-answers';
import { type CvChoice, fileWrite, offerCv, isCvField } from '@/utils/form-attach';
import { analysisFailure } from '@/utils/analysis-failure';
import { canRewrite, restorePrevious, rewriteQuestion, rewriteRow } from '@/utils/form-rewrite';
import { type FormExecuteScript, FormAccessError, fillTabForm, inspectTabForm, showTabField } from '@/utils/form-access';
import { loadFormCard } from '@/utils/form-card';
import { planFill } from '@/utils/form-plan';
import {
  editRow,
  fieldName,
  groupPositions,
  groupRows,
  isEdited,
  type ReviewRow,
  reviewRows,
  rowsToWrites,
  selectRow,
  shownValue,
} from '@/utils/form-review';
import { RunStatus, TimelineStep } from './Timeline';

/** Answers the form's questions with the user's model. */
export type AnswerQuestions = (questions: FormQuestion[], signal: AbortSignal) => Promise<FormAnswer[]>;

/** Rewrites one answer from the user's note, and adds the note's fact to Background when asked. */
export type RewriteAnswer = (
  request: { question: FormQuestion; current: string; note: string; addToBackground: boolean },
  signal: AbortSignal,
) => Promise<RewrittenAnswer & { added: boolean }>;

type Update = (id: string, change: (row: ReviewRow) => ReviewRow) => void;

/** Shows a field on the page: its name in the panel is a button that scrolls the page to it. */
const ShowField = createContext<((fieldId: string) => void) | null>(null);

/** The CVs a CV upload may get, for its choice in the row. */
const CvChoices = createContext<readonly CvChoice[]>([]);

/**
 * How a CV upload can get a CV for this job (canvas page "Autofill", ADR 0010): the skills that write
 * one, the one run last first, and the run of a skill's CV step for the current job. `run` gives the
 * file name of the new CV. Null `run` when there is no current job.
 */
export interface CvTailoring {
  skills: Skill[];
  run: ((skillId: string, signal: AbortSignal) => Promise<string>) | null;
  onReview: () => void;
  onMakeSkill: () => void;
}
const Tailoring = createContext<CvTailoring | null>(null);

type FormState =
  | { status: 'reading' }
  | { status: 'answering'; inspection: FormInspection; questions: number }
  | { status: 'failed'; message: string }
  | { status: 'review'; binding: FillBinding; inspection: FormInspection; rows: ReviewRow[]; note?: string }
  | { status: 'filling'; binding: FillBinding; inspection: FormInspection; rows: ReviewRow[] }
  | { status: 'done'; binding: FillBinding; inspection: FormInspection; rows: ReviewRow[]; outcomes: Map<string, FieldOutcome> }
  | { status: 'changed'; inspection: FormInspection };

// One panel, one pending approval: a new review replaces the last (PROJECT.md §10.6).
const approvals = new FillApprovals();

const executeScript: FormExecuteScript = (injection) =>
  browser.scripting.executeScript(
    injection as Parameters<typeof browser.scripting.executeScript>[0],
  ) as ReturnType<FormExecuteScript>;

/**
 * Autofill in the result (variant A of the canvas page "Autofill", ADR 0010): reads the form of the
 * tab, lists its fields in groups with the proposed values, editable in place, and fills only the
 * ticked ones after one click. Nothing is submitted.
 */
export function FormFill(props: {
  tabId: number;
  answerQuestions: AnswerQuestions | null;
  rewrite: RewriteAnswer | null;
  /** The CV tailored for this job, then the library's (ADR 0010). */
  cvChoices: readonly CvChoice[];
  tailoring: CvTailoring;
  /** The current job the form applies to, by name; null when there is none or the user said it is another. */
  job: string | null;
  onNotThisJob: () => void;
  onReadAgain: () => void;
}) {
  const { tabId, answerQuestions, rewrite, cvChoices, tailoring, job, onNotThisJob, onReadAgain } = props;
  const [state, setState] = useState<FormState>({ status: 'reading' });
  // Read once per mount: a fact added to Background changes the function, not the form.
  const answerRef = useRef(answerQuestions);
  answerRef.current = answerQuestions;
  const cvRef = useRef(cvChoices);
  cvRef.current = cvChoices;

  useEffect(() => {
    let current = true;
    const controller = new AbortController();
    const show = (next: FormState) => {
      if (current) setState(next);
    };
    const read = async (): Promise<FormState> => {
      const loaded = await loadFormCard(browser.storage.local);
      if (loaded.status === 'unreadable') {
        return { status: 'failed', message: 'Your form card could not be read. Open it in Profile to fix it.' };
      }
      try {
        const { binding, inspection } = await inspectTabForm(executeScript, tabId);
        const rows = offerCv(reviewRows(inspection, planFill(inspection, loaded.card)), cvRef.current);
        const questions = formQuestions(rows);
        if (questions.length === 0) return { status: 'review', binding, inspection, rows };
        const answerQuestions = answerRef.current;
        if (answerQuestions === null) {
          return {
            status: 'review',
            binding,
            inspection,
            rows,
            note: 'Choose a model in settings to answer the other questions.',
          };
        }
        show({ status: 'answering', inspection, questions: questions.length });
        try {
          const answers = await answerQuestions(questions, controller.signal);
          return { status: 'review', binding, inspection, rows: applyAnswers(rows, answers) };
        } catch (error) {
          if (controller.signal.aborted) throw error;
          // DevTools of this panel only; the form card values are still offered.
          console.error(error);
          const reason = error instanceof Error ? error.message : String(error);
          return { status: 'review', binding, inspection, rows, note: `The model did not answer the questions: ${reason}` };
        }
      } catch (error) {
        if (!(error instanceof FormAccessError)) throw error;
        // DevTools of this panel only; nothing is sent anywhere.
        console.error(error);
        return { status: 'failed', message: error.message };
      }
    };
    void read().then(show, (error: unknown) => {
      if (!controller.signal.aborted) throw error;
    });
    return () => {
      current = false;
      controller.abort();
    };
  }, [tabId]);

  if (state.status === 'reading') {
    return (
      <TimelineStep mark="cue" title="Reading the form" last>
        <Loading done={0} text="reading the fields and their options…" />
      </TimelineStep>
    );
  }
  if (state.status === 'failed') {
    return (
      <TimelineStep mark="idle" title="Could not read the form" last>
        <p className="note" role="alert">
          {state.message}
        </p>
        <ReadAgain onClick={onReadAgain} />
      </TimelineStep>
    );
  }

  const read = <ReadForm inspection={state.inspection} />;
  if (state.status === 'answering') {
    return (
      <>
        {read}
        <TimelineStep mark="cue" title="Answering the questions" last>
          <Loading done={1} text={`answering ${count(state.questions, 'question')}…`} />
        </TimelineStep>
      </>
    );
  }
  if (state.status === 'changed') {
    return (
      <>
        {read}
        <TimelineStep mark="idle" title="The form changed" last>
          <p className="note" role="status">
            Nothing was filled: the form changed after you reviewed it, so the review no longer matches it.
          </p>
          <ReadAgain onClick={onReadAgain} />
        </TimelineStep>
      </>
    );
  }
  const shownBinding = state.status === 'done' || state.status === 'review' || state.status === 'filling' ? state.binding : null;
  const show = (fieldId: string) => {
    if (shownBinding === null) return;
    void showTabField(executeScript, shownBinding, fieldId).then((result) => {
      // The review no longer matches the page, so a fill would fail as well.
      if (result === 'page_changed')
        setState((shown) => (shown.status === 'review' ? { status: 'changed', inspection: shown.inspection } : shown));
    });
  };
  if (state.status === 'done') {
    return (
      <ShowField.Provider value={show}>
        {read}
        <Filled rows={state.rows} outcomes={state.outcomes} onReadAgain={onReadAgain} />
      </ShowField.Provider>
    );
  }
  if (state.inspection.fields.length === 0) {
    return (
      <>
        {read}
        <TimelineStep mark="idle" title="No fields to fill" last>
          <p className="note">Open the form on the page first, then read it again.</p>
          <ReadAgain onClick={onReadAgain} />
        </TimelineStep>
      </>
    );
  }

  const { binding, rows } = state;
  const writes = rowsToWrites(rows);
  const files = rows.filter((row) => row.selected && row.group !== 'yours' && row.field.unsupported === 'file');
  const toFill = writes.length + files.length;
  const busy = state.status === 'filling';
  const update: Update = (id, change) =>
    setState((shown) =>
      shown.status === 'review' ? { ...shown, rows: shown.rows.map((row) => (row.field.id === id ? change(row) : row)) } : shown,
    );

  const fill = async () => {
    setState({ ...state, status: 'filling' });
    try {
      const attached = await Promise.all(files.map(async (row) => fileWrite(row, await renderCv(cvChoices, row.value))));
      const id = approvals.approve(binding, [...writes, ...attached]);
      const result = await fillTabForm(executeScript, approvals, id, binding);
      if (result.status === 'done') {
        setState({
          status: 'done',
          binding,
          inspection: state.inspection,
          rows,
          outcomes: new Map(result.outcomes.map((each) => [each.fieldId, each.outcome])),
        });
      } else if (result.status === 'page_changed') {
        setState({ status: 'changed', inspection: state.inspection });
      } else {
        setState({ status: 'failed', message: 'The page refused these values. Read the form again.' });
      }
    } catch (error) {
      if (error instanceof ApprovalError) {
        setState({ status: 'changed', inspection: state.inspection });
      } else if (error instanceof FormAccessError) {
        console.error(error);
        setState({ status: 'failed', message: error.message });
      } else if (error instanceof CvRenderError) {
        console.error(error);
        setState({ status: 'failed', message: 'The CV PDF could not be made, so nothing was filled. Read the form again.' });
      } else {
        throw error;
      }
    }
  };

  const groups = groupRows(rows);
  return (
    <CvChoices.Provider value={cvChoices}>
      <Tailoring.Provider value={tailoring}>
        <ShowField.Provider value={show}>
          {read}
          <TimelineStep mark="cue" title="Fill" last>
            {job !== null && (
              <p className="note">
                For <strong>{job}</strong> ·{' '}
                <button type="button" className="link" disabled={busy} onClick={onNotThisJob}>
                  Not this job
                </button>
              </p>
            )}
            <p className="form-warn">
              <InfoIcon />
              <span>Filling can start the site's own scripts. Nothing is submitted: you send the form yourself.</span>
            </p>
            <p className="note">
              Click a name to see the field on the page, a value to change it; a changed one has a blue bar. A guess is the
              model's best guess: check it.
            </p>
            {state.status === 'review' && state.note !== undefined && (
              <p className="note" role="status">
                {state.note}
              </p>
            )}
            <FieldGroup title="Ready" rows={groups.ready} update={update} rewrite={rewrite} />
            <FieldGroup
              title="Check before filling"
              hint="Answers a site may judge you by. Tick the ones to fill."
              rows={groups.check}
              update={update}
              rewrite={rewrite}
            />
            <FieldGroup title="Already filled" rows={groups.filled} update={update} rewrite={rewrite} replace />
            <YoursGroup rows={groups.yours} update={update} rewrite={rewrite} />
            <div className="form-actions">
              <button type="button" className="form-go" disabled={busy || toFill === 0} onClick={() => void fill()}>
                {busy ? 'Filling…' : toFill === 0 ? 'Tick a field to fill' : `Fill ${count(toFill, 'field')}`}
              </button>
              <ReadAgain onClick={onReadAgain} disabled={busy} />
            </div>
          </TimelineStep>
        </ShowField.Provider>
      </Tailoring.Provider>
    </CvChoices.Provider>
  );
}

class CvRenderError extends Error {}

/** The PDF of the chosen CV, in the design of its base CV; the renderer loads on the first fill. */
async function renderCv(choices: readonly CvChoice[], fileName: string): Promise<Uint8Array> {
  const choice = choices.find((each) => each.fileName === fileName);
  if (choice === undefined) throw new CvRenderError(`No CV named ${fileName}`);
  try {
    const [{ renderDocument }, { loadFonts }] = await Promise.all([
      import('@sabiobra/documents'),
      import('@sabiobra/documents/browser'),
    ]);
    return await renderDocument(choice.document, choice.style, await loadFonts());
  } catch (cause) {
    throw new CvRenderError('The CV could not be rendered', { cause });
  }
}

function ReadForm(props: { inspection: FormInspection }) {
  const { inspection } = props;
  return (
    <TimelineStep mark="fits" title="Read the form">
      <p className="subject">
        <strong>{count(inspection.fields.length, 'field')}</strong> · {hostOf(inspection.origin)}
        {inspection.truncated && ', the first ones only'}
      </p>
    </TimelineStep>
  );
}

function FieldGroup(props: {
  title: string;
  hint?: string;
  rows: ReviewRow[];
  update: Update;
  rewrite: RewriteAnswer | null;
  replace?: boolean;
}) {
  const { title, hint, rows, update, rewrite, replace = false } = props;
  if (rows.length === 0) return null;
  return (
    <div className="form-group">
      <h4 className="form-group-label">
        {title} · {rows.length}
      </h4>
      {hint !== undefined && <p className="form-group-hint">{hint}</p>}
      <ul className="form-rows">
        {rows.map((row) => {
          const name = fieldName(row.field);
          return (
            <li key={row.field.id} className={isEdited(row) ? 'form-row form-row-edited' : 'form-row'}>
              <input
                type="checkbox"
                checked={row.selected}
                disabled={row.value.trim() === ''}
                aria-label={`Fill ${name}`}
                onChange={(event) => update(row.field.id, (shown) => selectRow(shown, event.target.checked))}
              />
              <span className="form-label">
                <FieldName row={row} />
                {row.guess && <span className="form-guess"> · guess</span>}
              </span>
              <span className="form-cell">
                {replace && <span className="form-replace">Replace with</span>}
                <ValueEditor row={row} name={name} onChange={(value) => update(row.field.id, (shown) => editRow(shown, value))} />
              </span>
              {rewrite !== null && canRewrite(row) && <NoteRewrite row={row} update={update} rewrite={rewrite} />}
              {isCvField(row.field) && <CvTailor row={row} update={update} />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** The value in place: a choice from the form's own options, a text field, or Yes for a checkbox. */
function ValueEditor(props: { row: ReviewRow; name: string; onChange: (value: string) => void }) {
  const { row, name, onChange } = props;
  const { field } = row;
  const cvChoices = useContext(CvChoices);
  if (field.unsupported === 'file') {
    return (
      <select className="form-value" aria-label={name} value={row.value} onChange={(event) => onChange(event.target.value)}>
        {cvChoices.map((choice) => (
          <option key={choice.fileName} value={choice.fileName}>
            {choice.fileName}
            {choice.forJob === true && ' · for this job'}
          </option>
        ))}
      </select>
    );
  }
  if (field.kind === 'checkbox') return <span className="form-value form-value-fixed">{shownValue(row)}</span>;
  if (field.kind === 'checkbox-group') {
    const chosen = new Set(groupPositions(row.value));
    const toggle = (position: number, on: boolean) => {
      const next = field.options.map((_, index) => index).filter((index) => (index === position ? on : chosen.has(index)));
      // No option left means nothing to write, which unticks the field.
      onChange(next.length === 0 ? '' : JSON.stringify(next));
    };
    return (
      <fieldset className="form-choices" aria-label={name}>
        {field.options.map((option, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: options are fixed for the inspection and their labels may repeat.
          <label key={`${index}-${option.label}`}>
            <input type="checkbox" checked={chosen.has(index)} onChange={(event) => toggle(index, event.target.checked)} />
            {option.label}
          </label>
        ))}
      </fieldset>
    );
  }
  if (field.kind === 'select' || field.kind === 'radio-group' || (field.kind === 'combobox' && field.options.length > 0)) {
    return (
      <select className="form-value" aria-label={name} value={row.value} onChange={(event) => onChange(event.target.value)}>
        {field.options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    );
  }
  const limit = field.maxLength ?? undefined;
  if (field.kind === 'textarea') {
    return (
      <textarea
        className="form-value"
        aria-label={name}
        value={row.value}
        maxLength={limit}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  }
  return (
    <input
      className="form-value"
      aria-label={name}
      type={field.kind === 'date' ? 'date' : 'text'}
      value={row.value}
      maxLength={limit}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

function YoursGroup(props: { rows: ReviewRow[]; update?: Update; rewrite?: RewriteAnswer | null }) {
  const { rows, update, rewrite = null } = props;
  if (rows.length === 0) return null;
  return (
    <div className="form-group">
      <h4 className="form-group-label">For you · {rows.length}</h4>
      <ul className="form-rows">
        {rows.map((row) => (
          <li key={row.field.id} className="form-row">
            <span className="status status-not-checked" aria-hidden="true" />
            <span className="form-label">
              <FieldName row={row} />
            </span>
            <span className="form-cell form-reason">{row.reason}</span>
            {update !== undefined && rewrite !== null && canRewrite(row) && (
              <NoteRewrite row={row} update={update} rewrite={rewrite} answerLabel="Answer with a note" />
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Under a free-text answer: the user says what to change, and one request rewrites this answer only
 * (ADR 0010). "Use previous" brings the last text back; "Also add to background" keeps the note's fact.
 */
function NoteRewrite(props: { row: ReviewRow; update: Update; rewrite: RewriteAnswer; answerLabel?: string }) {
  const { row, update, rewrite, answerLabel = 'Change with a note' } = props;
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [addFact, setAddFact] = useState(false);
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const name = fieldName(row.field);

  const submit = async () => {
    setWorking(true);
    setMessage(null);
    try {
      const done = await rewrite(
        { question: rewriteQuestion(row), current: row.value, note: note.trim(), addToBackground: addFact },
        new AbortController().signal,
      );
      update(row.field.id, (shown) => rewriteRow(shown, done.answer));
      setOpen(false);
      setNote('');
      setMessage(done.added ? `Added to background: ${done.noteFact}` : null);
    } catch (error) {
      // DevTools of this panel only.
      console.error(error);
      setMessage(`Not rewritten: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      setWorking(false);
    }
  };

  return (
    <div className="form-note">
      {!open && (
        <p className="form-note-links">
          <button type="button" className="link" onClick={() => setOpen(true)}>
            {row.value.trim() === '' ? answerLabel : 'Change with a note'}
          </button>
          {row.previous !== null && (
            <button type="button" className="link" onClick={() => update(row.field.id, restorePrevious)}>
              Use previous
            </button>
          )}
        </p>
      )}
      {open && (
        <form
          className="form-note-editor"
          onSubmit={(event) => {
            event.preventDefault();
            if (note.trim() !== '' && !working) void submit();
          }}
        >
          <textarea
            className="form-value"
            aria-label={`What to change in ${name}`}
            placeholder="Add that I moved the app from Angular 20 to 21"
            value={note}
            maxLength={1000}
            disabled={working}
            onChange={(event) => setNote(event.target.value)}
          />
          <label className="form-note-add">
            <input type="checkbox" checked={addFact} disabled={working} onChange={(event) => setAddFact(event.target.checked)} />
            Also add to background
          </label>
          <p className="form-note-links">
            <button type="submit" className="form-again" disabled={working || note.trim() === ''}>
              {working ? 'Rewriting…' : 'Rewrite'}
            </button>
            <button type="button" className="link" disabled={working} onClick={() => setOpen(false)}>
              Cancel
            </button>
          </p>
        </form>
      )}
      {message !== null && (
        <p className="form-note-message" role="status">
          {message}
        </p>
      )}
    </div>
  );
}

function FieldName(props: { row: ReviewRow }) {
  const show = useContext(ShowField);
  const name = fieldName(props.row.field);
  if (show === null) return name;
  return (
    <button type="button" className="form-name" title="Show on the page" onClick={() => show(props.row.field.id)}>
      {name}
    </button>
  );
}

/**
 * Under the CV of a CV upload: tailor one for this job with a CV skill, in the row, while the rest of
 * the form waits; then review it in the CV step. The new CV is chosen, never ticked for the user.
 */
function CvTailor(props: { row: ReviewRow; update: Update }) {
  const { row, update } = props;
  const tailoring = useContext(Tailoring);
  const choices = useContext(CvChoices);
  const [skillId, setSkillId] = useState<string | null>(null);
  const [work, setWork] = useState<AbortController | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  if (tailoring === null) return null;
  const { skills, run, onReview, onMakeSkill } = tailoring;
  const chosen = choices.find((choice) => choice.fileName === row.value);

  if (skills.length === 0) {
    return (
      <div className="form-note">
        <p className="form-note-message">No skill writes a CV yet: the library CV is attached as it is.</p>
        <p className="form-note-links">
          <button type="button" className="link" onClick={onMakeSkill}>
            Make a CV skill
          </button>
        </p>
      </div>
    );
  }
  if (run === null) {
    return (
      <div className="form-note">
        <p className="form-note-message">No job read yet. Open the job page, run a CV skill there, then come back to the form.</p>
      </div>
    );
  }

  const skill = skills.find((each) => each.id === skillId) ?? skills[0];
  const tailor = async () => {
    if (skill === undefined) return;
    const controller = new AbortController();
    setWork(controller);
    setMessage(null);
    try {
      const fileName = await run(skill.id, controller.signal);
      // Chosen, not ticked: attaching stays the user's choice (ADR 0010).
      update(row.field.id, (shown) => ({ ...shown, value: fileName, proposed: fileName }));
    } catch (error) {
      const failure = analysisFailure(error);
      if (failure.kind === 'failed') {
        console.warn(`Tailoring from the form failed: ${failure.diagnostic}`);
        setMessage(failure.message);
      }
    } finally {
      setWork(null);
    }
  };

  return (
    <div className="form-note">
      {chosen?.forJob && work === null && (
        <p className="form-note-links">
          <span className="form-note-message">For this job</span>
          <button type="button" className="link" onClick={onReview}>
            Review the CV
          </button>
        </p>
      )}
      {work !== null ? (
        <p className="form-note-links" role="status">
          <span className="form-note-message">Tailoring the CV with {skill?.name}…</span>
          <button type="button" className="link" onClick={() => work.abort()}>
            Stop
          </button>
        </p>
      ) : (
        <p className="form-note-links">
          <button type="button" className="form-again" onClick={() => void tailor()}>
            {chosen?.forJob ? 'Tailor again' : 'Tailor a CV'}
          </button>
          {skills.length > 1 ? (
            <select
              className="form-value"
              aria-label="Skill that tailors the CV"
              value={skill?.id}
              onChange={(event) => setSkillId(event.target.value)}
            >
              {skills.map((each) => (
                <option key={each.id} value={each.id}>
                  {each.name}
                </option>
              ))}
            </select>
          ) : (
            <span className="form-note-message">{skill?.name}</span>
          )}
        </p>
      )}
      {message !== null && (
        <p className="form-note-message" role="alert">
          {message}
        </p>
      )}
    </div>
  );
}

/** After the fill: each written field with a tick, or a grey question when the page did not keep it. */
function Filled(props: { rows: ReviewRow[]; outcomes: Map<string, FieldOutcome>; onReadAgain: () => void }) {
  const { rows, outcomes, onReadAgain } = props;
  const written = rows.filter((row) => outcomes.has(row.field.id));
  const toCheck = written.filter((row) => outcomes.get(row.field.id) === 'not_verified').length;
  const yours = rows.filter((row) => row.group === 'yours');
  return (
    <TimelineStep mark="fits" title="Filled" last>
      <p className="subject" role="status">
        <strong>{written.length - toCheck} filled</strong>
        {toCheck > 0 && `, ${toCheck} to check`} · nothing submitted
      </p>
      <p className="note">Check the form on the page and send it when you are ready.</p>
      <ul className="form-rows">
        {written.map((row) =>
          outcomes.get(row.field.id) === 'filled' ? (
            <li key={row.field.id} className="form-row">
              <StatusMark status="met" label="filled" />
              <span className="form-label">
                <FieldName row={row} />
              </span>
              <span className="form-cell form-value form-value-fixed">{shownValue(row)}</span>
            </li>
          ) : (
            <li key={row.field.id} className="form-row">
              <StatusMark status="unclear" label="not confirmed" />
              <span className="form-label">
                <FieldName row={row} />
              </span>
              <span className="form-cell form-reason">The site changed it: check it on the page</span>
            </li>
          ),
        )}
      </ul>
      <YoursGroup rows={yours} />
      <div className="form-actions">
        <ReadAgain onClick={onReadAgain} />
      </div>
    </TimelineStep>
  );
}

function StatusMark(props: { status: 'met' | 'unclear'; label: string }) {
  const { status, label } = props;
  const path = status === 'met' ? 'M3.5 7.2l2.3 2.3 4.7-5' : 'M5.2 5.2a1.9 1.9 0 1 1 2.6 1.8c-.5.2-.8.6-.8 1.1v.4M7 10.6v.1';
  return (
    <span className={`status status-${status}`} role="img" aria-label={label}>
      <svg
        width="12"
        height="12"
        viewBox="0 0 14 14"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d={path} />
      </svg>
    </span>
  );
}

function ReadAgain(props: { onClick: () => void; disabled?: boolean }) {
  return (
    <button type="button" className="form-again" onClick={props.onClick} disabled={props.disabled}>
      Read the form again
    </button>
  );
}

/** While the form is read and answered: the ring of the two steps and the outline of the rows to come. */
function Loading(props: { done: number; text: string }) {
  const { done, text } = props;
  return (
    <>
      <RunStatus progress={{ done, total: 2, text }}>{text}</RunStatus>
      <div className="form-wait" aria-hidden="true">
        {[64, 48, 72, 56].map((width) => (
          <div key={width} className="form-wait-row">
            <span className="wait-bar form-wait-label" />
            <span className="wait-bar form-wait-value" style={{ width: `${width}%` }} />
          </div>
        ))}
      </div>
    </>
  );
}

function InfoIcon() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 7.5v.5" />
    </svg>
  );
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

function hostOf(origin: string): string {
  try {
    return new URL(origin).host;
  } catch {
    return origin;
  }
}
