import { type LetterDocument, type LetterStyle, plainText, type TextRun } from '@sabiobra/contracts';
import {
  deleteLetterLine,
  editLetterLine,
  insertLetterLine,
  type LetterDraft,
  type LetterDraftEdit,
  type LetterLine,
  type LetterPart,
  letterEditCount,
  letterLineText,
  letterText,
  restoreLetterLine,
  startLetterDraft,
  textPlaceholders,
} from '@sabiobra/text-writer';
import { Fragment, useState, type ReactNode } from 'react';
import { tailoredFileName } from '@/utils/cv-file-name';
import type { LetterResult, LetterSource } from '@/utils/write-letter';
import { DownloadIcon, Line, LineEditor, Runs, savePdf } from './DocumentLines';
import { TimelineStep } from './Timeline';
import { BasedOn, CopyButton, FactsOpenNote, PageQuotesNote, PlaceholderNote } from './WrittenParts';

/** The part whose editor is open: an edit of a part, or a new part after one. */
type OpenEditor = { mode: 'edit'; line: LetterLine } | { mode: 'add'; after: LetterPart };

const sameLine = (a: LetterLine, b: LetterLine) => JSON.stringify(a) === JSON.stringify(b);
const edited = { kind: 'edited' } as const;

/**
 * The cover letter step: the letter in the header and design of the sample letter, for the user to
 * edit in place, copy or download (PROJECT.md §10.3); nothing is sent. The edits are kept in
 * `draft`, which is null until the first one. Placeholders left in the letter are noted, never block.
 */
export function LetterStep(props: {
  letter: LetterResult;
  /** The hiring company, for the file name; null when the job does not name it. */
  company: string | null;
  draft: LetterDraft | null;
  onDraft: (draft: LetterDraft) => void;
  last: boolean;
}) {
  const { letter, company, draft, onDraft, last } = props;
  const [open, setOpen] = useState<OpenEditor | null>(null);
  if (letter.status === 'skipped') {
    return (
      <TimelineStep mark="idle" title="Cover letter" last={last}>
        <p className="note">{letter.reason}</p>
      </TimelineStep>
    );
  }

  const current = draft ?? startLetterDraft(letter.written.document);
  const text = letterText(current.document);
  const { header } = current.document;
  // The header counts too: without a PDF sample and a name in the form card it asks for the name.
  const placeholders = textPlaceholders([header.name, ...header.lines.map(plainText), text].join('\n'));
  const edits = letterEditCount(current);
  const words = text.split(/\s+/).filter((word) => word !== '').length;

  const apply = (result: LetterDraftEdit): string | null => {
    if (!result.ok) return result.message;
    onDraft(result.draft);
    setOpen(null);
    return null;
  };

  return (
    <TimelineStep mark="cue" title="Cover letter" last={last}>
      <section className="cv-result" aria-label="Cover letter">
        <p className="cv-meta">
          <SourceLine source={letter.source} /> · {words} {words === 1 ? 'word' : 'words'}
          {edits > 0 && ` · ${edits} ${edits === 1 ? 'edit' : 'edits'}`}
        </p>
        <LetterPreview draft={current} open={open} onOpen={setOpen} onClose={() => setOpen(null)} apply={apply} />
        <p className="cv-legend cv-hint">
          Click a line to edit it{edits > 0 ? '; hover an edited one to see the written one' : ''}.
        </p>
        <DownloadPdf
          document={current.document}
          style={letter.source.kind === 'letter' ? letter.source.style : null}
          fileName={tailoredFileName(letter.source.kind === 'none' ? 'Cover letter' : letter.source.fileName, company)}
        />
        <CopyButton text={text} label="Copy the text" />
        <PlaceholderNote
          placeholders={placeholders}
          text="Fill in before sending: the letter has no data for these. They stay in the PDF and the copy until you edit them."
        />
        <FactsOpenNote open={letter.factsOpen} what="letter" />
        <BasedOn facts={letter.written.facts} />
        <PageQuotesNote quotes={letter.written.pageQuotes} />
      </section>
    </TimelineStep>
  );
}

/** A paragraph as the preview shows it: its lines with their breaks. */
function Paragraph(props: { lines: readonly TextRun[][] }) {
  // Lines never move within a paragraph while it is shown: the position is the key.
  return props.lines.map((runs, index) => (
    // biome-ignore lint/suspicious/noArrayIndexKey: see above.
    <Fragment key={index}>
      {index > 0 && <br />}
      <Runs runs={runs} />
    </Fragment>
  ));
}

/** The whole letter, every part of it a line to edit: the name, the header lines and the paragraphs. */
function LetterPreview(props: {
  draft: LetterDraft;
  open: OpenEditor | null;
  onOpen: (editor: OpenEditor) => void;
  onClose: () => void;
  apply: (result: LetterDraftEdit) => string | null;
}) {
  const { draft, open, onOpen, onClose, apply } = props;
  const { header, paragraphs } = draft.document;
  const isOpen = (line: LetterLine) => open?.mode === 'edit' && sameLine(open.line, line);
  const addsAfter = (line: LetterLine) => open?.mode === 'add' && sameLine(open.after, line);

  const row = (line: LetterLine, spec: { marked: boolean; was: ReactNode | null; content: ReactNode }) => (
    <>
      {isOpen(line) ? (
        <LineEditor
          text={letterLineText(draft, line)}
          plain={line.type === 'name'}
          multiline={line.type === 'paragraph'}
          onDone={(text) => apply(editLetterLine(draft, line, typeof text === 'string' ? text : ''))}
          onCancel={onClose}
          onRestore={spec.was !== null ? () => apply({ ok: true, draft: restoreLetterLine(draft, line) }) : null}
          onDelete={line.type === 'name' ? null : () => apply(deleteLetterLine(draft, line))}
          onAddBelow={line.type === 'name' ? null : () => onOpen({ mode: 'add', after: line })}
          addLabel={line.type === 'paragraph' ? 'Add a paragraph below' : undefined}
        />
      ) : (
        <Line change={spec.marked ? edited : null} was={spec.was} onOpen={() => onOpen({ mode: 'edit', line })}>
          {spec.content}
        </Line>
      )}
      {line.type !== 'name' && addsAfter(line) && (
        <LineEditor
          text=""
          multiline={line.type === 'paragraph'}
          onDone={(text) => apply(insertLetterLine(draft, line, typeof text === 'string' ? text : ''))}
          onCancel={onClose}
        />
      )}
    </>
  );

  return (
    <article className="cv-preview">
      <h4>{row({ type: 'name' }, { marked: draft.name !== null, was: draft.name, content: header.name })}</h4>
      {header.lines.map((runs, index) => {
        const change = draft.lines[index] ?? null;
        // Lines move only when the user adds or deletes one, and every editor closes then: the position is the key.
        const key = index;
        return (
          <div key={key}>
            {row(
              { type: 'header', line: index },
              {
                marked: change !== null,
                was: change?.original ? <Runs runs={change.original} /> : null,
                content: <Runs runs={runs} />,
              },
            )}
          </div>
        );
      })}
      {paragraphs.map((lines, index) => {
        const change = draft.paragraphs[index] ?? null;
        const key = index;
        return (
          <div key={key} className="letter-paragraph">
            {row(
              { type: 'paragraph', paragraph: index },
              {
                marked: change !== null,
                was: change?.original ? <Paragraph lines={change.original} /> : null,
                content: <Paragraph lines={lines} />,
              },
            )}
          </div>
        );
      })}
    </article>
  );
}

/**
 * Renders the letter as the user left it in the design of its PDF sample, or in the neutral design
 * without one (`style` null), and saves it; the renderer loads on the first click.
 */
function DownloadPdf(props: { document: LetterDocument; style: LetterStyle | null; fileName: string }) {
  const { document: letterDocument, style, fileName } = props;
  const [state, setState] = useState<'idle' | 'rendering' | 'failed'>('idle');

  const download = async () => {
    setState('rendering');
    try {
      const [{ NEUTRAL_LETTER_STYLE, renderLetter }, { loadFonts }] = await Promise.all([
        import('@sabiobra/documents'),
        import('@sabiobra/documents/browser'),
      ]);
      savePdf(await renderLetter(letterDocument, style ?? NEUTRAL_LETTER_STYLE, await loadFonts()), fileName);
      setState('idle');
    } catch (error) {
      // DevTools of this panel only; the letter stays in the panel.
      console.error(error);
      setState('failed');
    }
  };

  return (
    <>
      <button type="button" className="cv-download" disabled={state === 'rendering'} onClick={() => void download()}>
        <DownloadIcon />
        {state === 'rendering' ? 'Preparing the PDF…' : 'Download PDF'}
      </button>
      {state === 'failed' && (
        <p className="cv-note cv-note-check" role="alert">
          The PDF could not be made. Try again; if it fails again, check the sample letter in settings.
        </p>
      )}
    </>
  );
}

/** What the letter was written from, as the meta line names it. */
function SourceLine(props: { source: LetterSource }) {
  const { source } = props;
  if (source.kind === 'letter') {
    return (
      <>
        From <span className="cv-file">{source.fileName}</span>
      </>
    );
  }
  if (source.kind === 'text') {
    return (
      <>
        Voice of <span className="cv-file">{source.fileName}</span> · neutral design
      </>
    );
  }
  return <>No sample letter · neutral design</>;
}
