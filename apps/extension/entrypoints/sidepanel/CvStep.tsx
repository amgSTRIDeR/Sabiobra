import { plainText, runsToMarkup, type CvBlock, type CvDocument, type TextRun } from '@sabiobra/contracts';
import {
  type BlockChange,
  type BlockLine,
  type CvChanges,
  type CvDraft,
  cvLengthChange,
  type DraftEdit,
  type DraftLine,
  deleteLine,
  draftFactNotes,
  editLine,
  insertLine,
  type LineText,
  restoreOriginal,
} from '@sabiobra/cv-builder';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { tailoredFileName } from '@/utils/cv-file-name';
import type { CvOutcome, CvResult } from '@/utils/write-cv';
import { TimelineStep } from './Timeline';

/** Above this, the CV may no longer fit the pages of the base CV. */
const LENGTH_WARNING = 0.1;

const PICKED_BY = {
  only: "the skill's only CV",
  overlap: 'most skills in common with the job',
  close: 'first of the CVs closest to the job; check that it is the right one',
  user: 'your choice',
} as const;

/** The line whose editor is open: an edit of a line, or a new line after one. */
type OpenEditor = { mode: 'edit'; line: DraftLine } | { mode: 'add'; after: BlockLine };

const sameLine = (a: DraftLine, b: DraftLine) =>
  a.type === 'headline' ? b.type === 'headline' : b.type === 'block' && a.section === b.section && a.block === b.block;

/**
 * The CV step: the tailored CV on the lime card with its changes marked, and its PDF in the design of
 * the base CV. The user edits any line in place before the download (PROJECT.md §10.2); the edits
 * are kept in `draft`, which is null until the first one.
 */
export function CvStep(props: {
  cv: CvResult;
  /** The hiring company, for the file name; null when the job does not name it. */
  company: string | null;
  busy: boolean;
  draft: CvDraft | null;
  onDraft: (draft: CvDraft) => void;
  onChoose: (fileId: string) => void;
  last: boolean;
}) {
  const { cv, company, busy, draft, onDraft, onChoose, last } = props;
  const [open, setOpen] = useState<OpenEditor | null>(null);
  if (cv.status === 'skipped') {
    return (
      <TimelineStep mark="idle" title="CV" last={last}>
        <p className="note">{cv.reason}</p>
      </TimelineStep>
    );
  }

  const current: CvDraft = draft ?? { document: cv.tailored.document, changes: cv.changes };
  const { operations } = cv.tailored;
  const edits = editCount(current.changes);
  const percent = Math.round(cvLengthChange(cv.base, current.document) * 100);

  const editor: LineEditing = {
    open,
    onOpen: setOpen,
    onClose: () => setOpen(null),
    apply: (result) => {
      if (!result.ok) return result.message;
      onDraft(result.draft);
      setOpen(null);
      return null;
    },
    onRestore: (line) => {
      onDraft(restoreOriginal(current, line));
      setOpen(null);
    },
    onDelete: (line) => {
      onDraft(deleteLine(current, line));
      setOpen(null);
    },
    draft: current,
  };

  return (
    <TimelineStep mark="cue" title="CV" last={last}>
      <section className="cv-card" aria-label="Tailored CV">
        <div className="cv-head">
          <span className="cv-title">Tailored CV</span>
          <span>
            {operations.length === 0 ? 'No changes' : `${operations.length} ${operations.length === 1 ? 'change' : 'changes'}`}
            {edits > 0 && ` · ${edits} ${edits === 1 ? 'edit' : 'edits'}`}
          </span>
        </div>
        <CvPreview editor={editor} />
        <ChangesLegend changes={current.changes} />
        <p className="cv-line">Click a line to edit it before the download.</p>
        <DownloadPdf cv={cv} document={current.document} company={company} />
        <p className="cv-line">
          Based on <strong>{cv.fileName}</strong> ({PICKED_BY[cv.pickedBy]}). Length {percent >= 0 ? '+' : ''}
          {percent}% against it
          {percent / 100 > LENGTH_WARNING && ': it may no longer fit on the same pages.'}
        </p>
        {cv.choices.length > 1 && (
          <label className="cv-line cv-choose">
            {edits > 0 ? 'Tailor another CV (your edits here are dropped)' : 'Tailor another CV'}
            <select value={cv.fileId} disabled={busy} onChange={(event) => onChoose(event.target.value)}>
              {cv.choices.map((choice) => (
                <option key={choice.id} value={choice.id}>
                  {choice.fileName}
                </option>
              ))}
            </select>
          </label>
        )}
      </section>
    </TimelineStep>
  );
}

/** Lines the user edited, added or put back to the base by hand. */
function editCount(changes: CvChanges): number {
  const blocks = changes.blocks.flat().filter((change) => change?.kind === 'edited').length;
  return blocks + (changes.headline?.kind === 'edited' ? 1 : 0);
}

/**
 * Renders the CV as the user left it in the base CV's design and saves it. Blocked only while a
 * fixed fact the tailoring changed still differs and the skill keeps the facts (PROJECT.md §10.2,
 * ADR 0007); the user's own changes of facts are noted and never block. The renderer loads on the
 * first click.
 */
function DownloadPdf(props: { cv: CvOutcome; document: CvDocument; company: string | null }) {
  const { cv, document: cvDocument, company } = props;
  const [state, setState] = useState<{ status: 'idle' | 'rendering' } | { status: 'failed'; message: string }>({
    status: 'idle',
  });
  const notes = draftFactNotes(cv.base, cv.violations, cvDocument);
  const blocked = cv.factsLocked && notes.blocking.length > 0;

  const download = async () => {
    setState({ status: 'rendering' });
    try {
      const [{ renderDocument }, { loadFonts }] = await Promise.all([
        import('@sabiobra/documents'),
        import('@sabiobra/documents/browser'),
      ]);
      const pdf = await renderDocument(cvDocument, cv.style, await loadFonts());
      const url = URL.createObjectURL(new Blob([new Uint8Array(pdf)], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = tailoredFileName(cv.fileName, company);
      link.click();
      // The download has started by then; the URL is not needed after that.
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setState({ status: 'idle' });
    } catch (error) {
      // DevTools of this panel only; the CV stays in the panel.
      console.error(error);
      setState({
        status: 'failed',
        message: 'The PDF could not be made. Try again; if it fails again, check the base CV in settings.',
      });
    }
  };

  return (
    <>
      <button
        type="button"
        className="cv-download"
        disabled={blocked || state.status === 'rendering'}
        onClick={() => void download()}
      >
        <DownloadIcon />
        {state.status === 'rendering' ? 'Preparing the PDF…' : 'Download PDF'}
      </button>
      {cv.factsLocked ? (
        <>
          <FactNote
            text="Download is off: the tailoring changed facts that must stay as in the base CV. Put them back to turn it on."
            facts={notes.blocking}
          />
          <FactNote text="You changed facts of the base CV. Your own edits never block the download." facts={notes.yours} />
        </>
      ) : (
        <FactNote
          text="Facts differ from the base CV: this skill lets the CV change them."
          facts={[...notes.blocking, ...notes.yours]}
        />
      )}
      {state.status === 'failed' && (
        <p className="cv-line" role="alert">
          {state.message}
        </p>
      )}
    </>
  );
}

function FactNote(props: { text: string; facts: string[] }) {
  if (props.facts.length === 0) return null;
  return (
    <div className="cv-line" role="note">
      {props.text}
      <ul>
        {props.facts.map((fact) => (
          <li key={fact}>{fact}</li>
        ))}
      </ul>
    </div>
  );
}

function DownloadIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 4v11M7 10l5 5 5-5M5 20h14" />
    </svg>
  );
}

function Runs(props: { runs: readonly TextRun[] }) {
  // Runs never move within a block, so their position is a stable key.
  return props.runs.map((run, index) => {
    const key = index;
    return run.bold ? <strong key={key}>{run.text}</strong> : <span key={key}>{run.text}</span>;
  });
}

const CHANGE_TEXT: Record<BlockChange['kind'], string> = { added: 'Added', changed: 'Changed', moved: 'Moved', edited: 'Edited' };

/** A base line as plain text: an entry as its title and dates. */
function blockText(block: CvBlock): string {
  if (block.kind !== 'entry') return plainText(block.runs);
  return block.dates.length > 0 ? `${plainText(block.title)} | ${plainText(block.dates)}` : plainText(block.title);
}

/** The base version of a marked line, for "Was:" and "Use original"; null when the line is not in the base. */
function originalOf(change: BlockChange | null): CvBlock | null {
  return change?.kind === 'changed' || change?.kind === 'edited' ? change.original : null;
}

/** What the highlights mean, and what the preview cannot show: the lines taken out. */
function ChangesLegend(props: { changes: CvChanges }) {
  const kinds = new Set(props.changes.blocks.flat().flatMap((change) => (change === null ? [] : [change.kind])));
  if (props.changes.headline !== null) kinds.add(props.changes.headline.kind);
  const { removed } = props.changes;
  if (kinds.size === 0 && removed === 0) return null;
  return (
    <p className="cv-line cv-legend">
      {(['changed', 'added', 'moved', 'edited'] as const)
        .filter((kind) => kinds.has(kind))
        .map((kind) => (
          <span key={kind} className={`cv-mark cv-${kind}`}>
            {CHANGE_TEXT[kind]}
          </span>
        ))}
      {removed > 0 && (
        <span>
          {removed} {removed === 1 ? 'line' : 'lines'} removed
        </span>
      )}
      {(kinds.has('changed') || kinds.has('edited')) && <span>Hover a marked line to see the original.</span>}
    </p>
  );
}

/** The draft and what the preview does with a line: open its editor, apply an edit, put back, delete. */
interface LineEditing {
  draft: CvDraft;
  open: OpenEditor | null;
  onOpen: (editor: OpenEditor) => void;
  onClose: () => void;
  /** Applies an edit; returns why it was not applied, or null. */
  apply: (result: DraftEdit) => string | null;
  onRestore: (line: DraftLine) => void;
  onDelete: (line: BlockLine) => void;
}

/** The tailored CV as text: headline and sections, with the changes marked; the contact lines are those of the base. */
function CvPreview(props: { editor: LineEditing }) {
  const { editor } = props;
  const { document, changes } = editor.draft;
  const { header, sections } = document;
  const headline = header.lines[0];
  const isOpen = (line: DraftLine) => editor.open?.mode === 'edit' && sameLine(editor.open.line, line);
  const addsAfter = (line: BlockLine) => editor.open?.mode === 'add' && sameLine(editor.open.after, line);

  return (
    <article className="cv-preview">
      <h4>{header.name}</h4>
      {headline &&
        headline.every((run) => !run.link) &&
        (isOpen({ type: 'headline' }) ? (
          <LineEditor
            text={runsToMarkup(headline)}
            onDone={(text) => editor.apply(editLine(editor.draft, { type: 'headline' }, text))}
            onCancel={editor.onClose}
            onRestore={changes.headline === null ? null : () => editor.onRestore({ type: 'headline' })}
          />
        ) : (
          <Line
            change={changes.headline}
            was={changes.headline === null ? null : plainText(changes.headline.original)}
            onOpen={() => editor.onOpen({ mode: 'edit', line: { type: 'headline' } })}
          >
            <Runs runs={headline} />
          </Line>
        ))}
      {sections.map((section, sectionIndex) => (
        <section key={section.heading}>
          <h5>{section.heading}</h5>
          {section.blocks.map((block, index) => {
            const line: BlockLine = { type: 'block', section: sectionIndex, block: index };
            const change = changes.blocks[sectionIndex]?.[index] ?? null;
            const original = originalOf(change);
            // Lines move only when the user adds or deletes one, and every editor closes then: the position is the key.
            const key = index;
            return (
              <div key={key}>
                {isOpen(line) ? (
                  <LineEditor
                    text={
                      block.kind === 'entry'
                        ? { title: runsToMarkup(block.title), dates: runsToMarkup(block.dates) }
                        : runsToMarkup(block.runs)
                    }
                    onDone={(text) => editor.apply(editLine(editor.draft, line, text))}
                    onCancel={editor.onClose}
                    onRestore={original === null ? null : () => editor.onRestore(line)}
                    onDelete={block.kind === 'entry' ? null : () => editor.onDelete(line)}
                    onAddBelow={() => editor.onOpen({ mode: 'add', after: line })}
                  />
                ) : (
                  <Line
                    change={change}
                    was={original === null ? null : blockText(original)}
                    onOpen={() => editor.onOpen({ mode: 'edit', line })}
                  >
                    {block.kind === 'entry' ? (
                      <>
                        <strong>{plainText(block.title)}</strong>
                        {block.dates.length > 0 && ` · ${plainText(block.dates)}`}
                      </>
                    ) : (
                      <>
                        {block.kind === 'bullet' && '• '}
                        <Runs runs={block.runs} />
                      </>
                    )}
                  </Line>
                )}
                {addsAfter(line) && (
                  <LineEditor
                    text=""
                    onDone={(text) => editor.apply(insertLine(editor.draft, line, typeof text === 'string' ? text : ''))}
                    onCancel={editor.onClose}
                  />
                )}
              </div>
            );
          })}
        </section>
      ))}
    </article>
  );
}

/** A line of the preview: a button that opens its editor, highlighted when it differs from the base CV. */
function Line(props: {
  change: { kind: BlockChange['kind'] } | null;
  was: string | null;
  onOpen: () => void;
  children: ReactNode;
}) {
  const { change, was, onOpen, children } = props;
  const title = was === null || change?.kind === 'moved' ? 'Click to edit' : `Was: ${was}. Click to edit`;
  return (
    <button
      type="button"
      className={`cv-line-button${change ? ` cv-mark cv-${change.kind}` : ''}`}
      title={title}
      onClick={onOpen}
    >
      {change && <span className="visually-hidden">{CHANGE_TEXT[change.kind]}: </span>}
      {children}
    </button>
  );
}

/**
 * The editor of one line in place: the text in markup, or the title and dates of an entry. Enter
 * applies it, Escape cancels; a text the draft rejects stays open with the reason.
 */
function LineEditor(props: {
  text: LineText;
  onDone: (text: LineText) => string | null;
  onCancel: () => void;
  onRestore?: (() => void) | null;
  onDelete?: (() => void) | null;
  onAddBelow?: () => void;
}) {
  const { onDone, onCancel, onRestore, onDelete, onAddBelow } = props;
  const [text, setText] = useState(props.text);
  const [error, setError] = useState<string | null>(null);
  const first = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  useEffect(() => first.current?.focus(), []);

  const done = () => setError(onDone(text));
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      done();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      onCancel();
    }
  };
  const marked = (typeof text === 'string' ? text : `${text.title} ${text.dates}`).match(/\*\*|\]\(/) !== null;

  return (
    <div className="cv-editor">
      {typeof text === 'string' ? (
        <textarea
          ref={first}
          aria-label="Line text"
          value={text}
          rows={Math.max(2, Math.ceil(text.length / 48))}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
        />
      ) : (
        <>
          <label>
            Title
            <input
              ref={first}
              value={text.title}
              onChange={(event) => setText({ ...text, title: event.target.value })}
              onKeyDown={onKeyDown}
            />
          </label>
          <label>
            Dates
            <input
              value={text.dates}
              onChange={(event) => setText({ ...text, dates: event.target.value })}
              onKeyDown={onKeyDown}
            />
          </label>
        </>
      )}
      {marked && <p className="cv-editor-hint">Keep ** around bold text and [text](address) for a link.</p>}
      {error !== null && (
        <p className="cv-editor-hint" role="alert">
          {error}
        </p>
      )}
      <div className="cv-editor-actions">
        <button type="button" className="cv-editor-done" onClick={done}>
          Done
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
        {onRestore && (
          <button type="button" onClick={onRestore}>
            Use original
          </button>
        )}
        {onAddBelow && (
          <button type="button" onClick={onAddBelow}>
            Add a line below
          </button>
        )}
        {onDelete && (
          <button type="button" onClick={onDelete}>
            Delete
          </button>
        )}
      </div>
    </div>
  );
}
