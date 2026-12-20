import type { CvDocument, DocumentStyle, TextRun } from '@sabiobra/contracts';
import type { BlockChange, LineText } from '@sabiobra/cv-builder';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

// Parts of the CV and letter previews that the user edits in place (PROJECT.md §10.2, §10.3).

export function DownloadIcon() {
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

export function Runs(props: { runs: readonly TextRun[] }) {
  // Runs never move within a block, so their position is a stable key.
  return props.runs.map((run, index) => {
    const key = index;
    return run.bold ? <strong key={key}>{run.text}</strong> : <span key={key}>{run.text}</span>;
  });
}

export const CHANGE_TEXT: Record<BlockChange['kind'], string> = {
  added: 'Added',
  changed: 'Changed',
  moved: 'Moved',
  edited: 'Edited',
};

/** The PDF of a CV in the design of its base CV; the renderer and fonts load on the first call. */
export async function renderCvPdf(document: CvDocument, style: DocumentStyle): Promise<Uint8Array> {
  const [{ renderDocument }, { loadFonts }] = await Promise.all([
    import('@sabiobra/documents'),
    import('@sabiobra/documents/browser'),
  ]);
  return renderDocument(document, style, await loadFonts());
}

/** Saves a rendered PDF under the given name through a download link. */
export function savePdf(pdf: Uint8Array, fileName: string): void {
  const url = URL.createObjectURL(new Blob([new Uint8Array(pdf)], { type: 'application/pdf' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  // The download has started by then; the URL is not needed after that.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** A line of the preview: a button that opens its editor, highlighted when it differs from its base. */
export function Line(props: {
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
 * applies it, Escape cancels; a text the draft rejects stays open with the reason. In a paragraph
 * of several lines, such as a letter's sign-off, Shift+Enter starts a new line.
 */
export function LineEditor(props: {
  text: LineText;
  /** Plain text without markup: the name or a heading. */
  plain?: boolean;
  /** A paragraph whose text lines are its lines. */
  multiline?: boolean;
  onDone: (text: LineText) => string | null;
  onCancel: () => void;
  onRestore?: (() => void) | null;
  onDelete?: (() => void) | null;
  onAddBelow?: (() => void) | null;
  /** The label of the add button. */
  addLabel?: string;
}) {
  const { plain = false, multiline = false, onDone, onCancel, onRestore, onDelete, onAddBelow, addLabel } = props;
  const [text, setText] = useState(props.text);
  const [error, setError] = useState<string | null>(null);
  const first = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  useEffect(() => first.current?.focus(), []);

  const done = () => setError(onDone(text));
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && !(multiline && event.shiftKey)) {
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
          rows={Math.max(
            2,
            text.split('\n').reduce((rows, line) => rows + Math.max(1, Math.ceil(line.length / 48)), 0),
          )}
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
      {multiline && <p className="cv-editor-hint">Shift+Enter starts a new line.</p>}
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
            {addLabel ?? 'Add a line below'}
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
