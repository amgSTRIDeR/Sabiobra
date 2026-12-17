import { plainText, runsToMarkup, type CvBlock, type CvDocument, type TextRun } from '@sabiobra/contracts';
import {
  type BlockChange,
  type BlockLine,
  type CvDraft,
  cvLengthChange,
  type DraftEdit,
  type DraftLine,
  type HeaderLine,
  deleteLine,
  draftFactNotes,
  editLine,
  insertLine,
  type LineText,
  restoreOriginal,
  startDraft,
} from '@sabiobra/cv-builder';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Tooltip } from '@/components/Tooltip';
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
type OpenEditor = { mode: 'edit'; line: DraftLine } | { mode: 'add'; after: AddAfter };
/** A line another can be added after: not the name. */
type AddAfter = Exclude<DraftLine, { type: 'name' }>;

const sameLine = (a: DraftLine, b: DraftLine) => JSON.stringify(a) === JSON.stringify(b);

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

  const current: CvDraft = draft ?? startDraft(cv.tailored.document, cv.changes);
  const { operations } = cv.tailored;
  const edits = editCount(current);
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
      <section className="cv-result" aria-label="Tailored CV">
        <p className="cv-meta">
          <Tooltip text={`Picked: ${PICKED_BY[cv.pickedBy]}`}>
            <span className="cv-file">{cv.fileName}</span>
          </Tooltip>
          {' · '}
          {operations.length === 0 ? 'no changes' : `${operations.length} ${operations.length === 1 ? 'change' : 'changes'}`}
          {edits > 0 && ` · ${edits} ${edits === 1 ? 'edit' : 'edits'}`}
          {` · length ${percent >= 0 ? '+' : ''}${percent}%`}
        </p>
        <CvPreview editor={editor} />
        <ChangesLegend draft={current} />
        <DownloadPdf cv={cv} document={current.document} company={company} />
        {cv.pickedBy === 'close' && (
          <p className="cv-note">Several CVs fit this job about as well: check that {cv.fileName} is the right one.</p>
        )}
        {percent / 100 > LENGTH_WARNING && (
          <p className="cv-note cv-note-check">{percent}% longer than the base CV: it may no longer fit on the same pages.</p>
        )}
        {cv.choices.length > 1 && (
          <label className="cv-choose">
            <span>{edits > 0 ? 'Tailor another CV (drops your edits)' : 'Tailor another CV'}</span>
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
function editCount(draft: CvDraft): number {
  const blocks = draft.changes.blocks.flat().filter((change) => change?.kind === 'edited').length;
  const lines = draft.lines.filter((change) => change?.kind === 'edited').length;
  const headings = draft.headings.filter((heading) => heading !== null).length;
  return blocks + lines + headings + (draft.name === null ? 0 : 1);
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
            check
            text="Download is off: the tailoring changed facts that must stay as in the base CV. Put them back to turn it on."
            facts={notes.blocking}
          />
          <FactNote text="You changed facts of the base CV; your own edits never block the download." facts={notes.yours} />
        </>
      ) : (
        <FactNote
          text="Facts differ from the base CV: this skill lets the CV change them."
          facts={[...notes.blocking, ...notes.yours]}
        />
      )}
      {state.status === 'failed' && (
        <p className="cv-note cv-note-check" role="alert">
          {state.message}
        </p>
      )}
    </>
  );
}

function FactNote(props: { text: string; facts: string[]; check?: boolean }) {
  if (props.facts.length === 0) return null;
  return (
    <div className={props.check ? 'cv-note cv-note-check' : 'cv-note'} role="note">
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

/** A block as the preview shows it, in its weight: an entry as its title and dates, a bullet with its marker. */
function BlockContent(props: { block: CvBlock }) {
  const { block } = props;
  if (block.kind === 'entry') {
    return (
      <>
        <strong>{plainText(block.title)}</strong>
        {block.dates.length > 0 && ` · ${plainText(block.dates)}`}
      </>
    );
  }
  return (
    <>
      {block.kind === 'bullet' && '• '}
      <Runs runs={block.runs} />
    </>
  );
}

/** The base version of a marked line, for "Was:" and "Use original"; null when the line is not in the base. */
function originalOf(change: BlockChange | null): CvBlock | null {
  return change?.kind === 'changed' || change?.kind === 'edited' ? change.original : null;
}

/** What the highlights mean, what the preview cannot show (the lines taken out), and how to edit. */
function ChangesLegend(props: { draft: CvDraft }) {
  const { draft } = props;
  const kinds = new Set<BlockChange['kind']>(
    [...draft.changes.blocks.flat(), ...draft.lines].flatMap((change) => (change === null ? [] : [change.kind])),
  );
  if (draft.name !== null || draft.headings.some((heading) => heading !== null)) kinds.add('edited');
  const { removed } = draft.changes;
  const marked = kinds.has('changed') || kinds.has('edited');
  return (
    <div className="cv-legend">
      {(kinds.size > 0 || removed > 0) && (
        <p className="cv-keys">
          {(['changed', 'added', 'moved', 'edited'] as const)
            .filter((kind) => kinds.has(kind))
            .map((kind) => (
              <span key={kind} className="cv-key">
                <span className={`cv-swatch cv-${kind}`} aria-hidden="true" />
                {CHANGE_TEXT[kind]}
              </span>
            ))}
          {removed > 0 && (
            <span className="cv-key">
              {removed} {removed === 1 ? 'line' : 'lines'} removed
            </span>
          )}
        </p>
      )}
      <p className="cv-hint">
        {marked ? 'Click a line to edit it; hover a marked one to see the original.' : 'Click a line to edit it.'}
      </p>
    </div>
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
  onDelete: (line: HeaderLine | BlockLine) => void;
}

/** One line of the preview as `row` draws it. */
interface RowSpec {
  text: LineText;
  change: { kind: BlockChange['kind'] } | null;
  /** The base version, shown on hover as it looked; null when the line is not in the base. */
  was: ReactNode | null;
  canRestore: boolean;
  content: ReactNode;
  /** Wraps the line when it is not being edited, such as in a heading. */
  wrap?: (line: ReactNode) => ReactNode;
}

/**
 * The whole CV as text, every part of it a line to edit: the name, the header lines, the headings
 * and the blocks, with the changes marked. It is shown in full: the panel scrolls, not the CV.
 */
function CvPreview(props: { editor: LineEditing }) {
  const { editor } = props;
  const { document, changes } = editor.draft;
  const { header, sections } = document;
  const isOpen = (line: DraftLine) => editor.open?.mode === 'edit' && sameLine(editor.open.line, line);
  const addsAfter = (line: DraftLine) => editor.open?.mode === 'add' && sameLine(editor.open.after, line);

  const row = (line: DraftLine, spec: RowSpec) => {
    const deletable = line.type === 'header' || line.type === 'block';
    return (
      <>
        {isOpen(line) ? (
          <LineEditor
            text={spec.text}
            plain={line.type === 'name' || line.type === 'heading'}
            onDone={(text) => editor.apply(editLine(editor.draft, line, text))}
            onCancel={editor.onClose}
            onRestore={spec.canRestore ? () => editor.onRestore(line) : null}
            onDelete={deletable ? () => editor.onDelete(line) : null}
            onAddBelow={line.type === 'name' ? null : () => editor.onOpen({ mode: 'add', after: line })}
          />
        ) : (
          (spec.wrap ?? ((node) => node))(
            <Line change={spec.change} was={spec.was} onOpen={() => editor.onOpen({ mode: 'edit', line })}>
              {spec.content}
            </Line>,
          )
        )}
        {line.type !== 'name' && addsAfter(line) && (
          <LineEditor
            text=""
            onDone={(text) => editor.apply(insertLine(editor.draft, line, typeof text === 'string' ? text : ''))}
            onCancel={editor.onClose}
          />
        )}
      </>
    );
  };

  const edited = { kind: 'edited' } as const;
  return (
    <article className="cv-preview">
      {row(
        { type: 'name' },
        {
          text: header.name,
          change: editor.draft.name === null ? null : edited,
          was: editor.draft.name,
          canRestore: editor.draft.name !== null,
          content: header.name,
          wrap: (node) => <h4>{node}</h4>,
        },
      )}
      {header.lines.map((runs, index) => {
        const change = editor.draft.lines[index] ?? null;
        // Lines move only when the user adds or deletes one, and every editor closes then: the position is the key.
        const key = index;
        return (
          <div key={key}>
            {row(
              { type: 'header', line: index },
              {
                text: runsToMarkup(runs),
                change,
                was: change?.original ? <Runs runs={change.original} /> : null,
                canRestore: change !== null && change.original !== null,
                content: <Runs runs={runs} />,
              },
            )}
          </div>
        );
      })}
      {sections.map((section, sectionIndex) => {
        const renamed = editor.draft.headings[sectionIndex] ?? null;
        // Headings can be renamed and sections never move: the position is the key.
        const sectionKey = sectionIndex;
        return (
          <section key={sectionKey}>
            {row(
              { type: 'heading', section: sectionIndex },
              {
                text: section.heading,
                change: renamed === null ? null : edited,
                was: renamed,
                canRestore: renamed !== null,
                content: section.heading,
                wrap: (node) => <h5>{node}</h5>,
              },
            )}
            {section.blocks.map((block, index) => {
              const change = changes.blocks[sectionIndex]?.[index] ?? null;
              const original = originalOf(change);
              const key = index;
              return (
                <div key={key}>
                  {row(
                    { type: 'block', section: sectionIndex, block: index },
                    {
                      text:
                        block.kind === 'entry'
                          ? { title: runsToMarkup(block.title), dates: runsToMarkup(block.dates) }
                          : runsToMarkup(block.runs),
                      change,
                      was: original === null ? null : <BlockContent block={original} />,
                      canRestore: original !== null && change !== null && change.kind !== 'moved',
                      content: <BlockContent block={block} />,
                    },
                  )}
                </div>
              );
            })}
          </section>
        );
      })}
    </article>
  );
}

/** A line of the preview: a button that opens its editor, highlighted when it differs from the base CV. */
function Line(props: {
  change: { kind: BlockChange['kind'] } | null;
  was: ReactNode | null;
  onOpen: () => void;
  children: ReactNode;
}) {
  const { change, was, onOpen, children } = props;
  const id = useId();
  // A moved line has the same text as in the base: nothing to show.
  const showWas = was !== null && change !== null && change.kind !== 'moved';
  return (
    <button
      type="button"
      className={`cv-line-button${change ? ` cv-mark cv-${change.kind}` : ''}`}
      aria-describedby={showWas ? id : undefined}
      onClick={onOpen}
    >
      {change && <span className="visually-hidden">{CHANGE_TEXT[change.kind]}: </span>}
      {children}
      {showWas && (
        // Out of the button's name; screen readers get it as its description.
        <span id={id} className="cv-was" aria-hidden="true">
          <span className="cv-was-label">Was</span>
          {was}
        </span>
      )}
    </button>
  );
}

/**
 * The editor of one line in place: the text in markup, or the title and dates of an entry. Enter
 * applies it, Escape cancels; a text the draft rejects stays open with the reason.
 */
function LineEditor(props: {
  text: LineText;
  /** Plain text without markup: the name or a heading. */
  plain?: boolean;
  onDone: (text: LineText) => string | null;
  onCancel: () => void;
  onRestore?: (() => void) | null;
  onDelete?: (() => void) | null;
  onAddBelow?: (() => void) | null;
}) {
  const { plain = false, onDone, onCancel, onRestore, onDelete, onAddBelow } = props;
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
  const marked = !plain && (typeof text === 'string' ? text : `${text.title} ${text.dates}`).match(/\*\*|\]\(/) !== null;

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
