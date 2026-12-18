import { useState, type ReactNode } from 'react';
import type { LibraryFile } from '@sabiobra/contracts';
import { type ImportedPdf, importPdf, importPdfAs, readPdfText, renderDocument, renderLetter } from '@sabiobra/documents';
import { browserPdfJs, loadFonts } from '@sabiobra/documents/browser';
import { LibraryEditError, type NewFile, textFile } from '@/utils/library-edit';
import { DocumentPreview, LetterPreview } from './DocumentPreview';

export type Kind = LibraryFile['kind'];
export type { NewFile };

/** How a file is read, named for any use, not only for job applications (ADR 0009). */
export const KIND_TEXT: Record<Kind, { label: string; hint: string }> = {
  cv: { label: 'Document', hint: 'sections and entries, such as a CV' },
  letter: { label: 'Letter', hint: 'a letter, such as a cover letter' },
  text: { label: 'Text', hint: 'material sent to the model as is' },
};

/** The picked file, kept in memory so it can be read again as another kind before it is added. */
type Source = { kind: 'pdf'; name: string; data: Uint8Array } | { kind: 'text'; name: string; text: string };

type UploadState =
  | { status: 'idle' }
  | { status: 'pasting'; name: string; text: string; reason: string | null }
  | { status: 'reading' }
  /** `notice` says why the file was read as another kind than the one asked for. */
  | { status: 'read'; source: Source; file: NewFile; pages: number | null; notice: string | null }
  | { status: 'failed'; reason: string };

const TEXT_FILE = /\.(txt|md|markdown)$/i;

/**
 * Reads a PDF, a text file or pasted text and shows what was read; it joins the library only when
 * the user keeps it. A fixed kind reads it as a skill needs it; without one, a PDF is read as what
 * it looks like, and the user can read it as another kind before adding it.
 */
export function Upload(props: { kind: Kind | null; onAdd: (file: NewFile) => Promise<void> }) {
  const { kind, onAdd } = props;
  const [upload, setUpload] = useState<UploadState>({ status: 'idle' });
  const pdfKinds = kind === null;
  // A sample letter may be a text too: its voice is all a letter needs from it.
  const takesText = kind === null || kind === 'text' || kind === 'letter';

  const read = async (source: Source, as: Kind | null) => {
    setUpload({ status: 'reading' });
    const result = await readSource(source, as);
    setUpload(
      result.ok
        ? { status: 'read', source, file: result.file, pages: result.pages, notice: result.notice }
        : { status: 'failed', reason: result.reason },
    );
  };

  const pick = async (picked: File) => {
    if (TEXT_FILE.test(picked.name)) {
      if (!takesText) {
        setUpload({ status: 'failed', reason: 'This place needs a PDF.' });
        return;
      }
      await read({ kind: 'text', name: picked.name, text: await picked.text() }, 'text');
      return;
    }
    await read({ kind: 'pdf', name: picked.name, data: new Uint8Array(await picked.arrayBuffer()) }, kind);
  };

  const keep = async (file: NewFile) => {
    try {
      await onAdd(file);
      setUpload({ status: 'idle' });
    } catch (caught) {
      // A rule of the library, such as a taken name, is shown; anything else is a bug and is not hidden.
      if (!(caught instanceof LibraryEditError)) throw caught;
      setUpload({ status: 'failed', reason: caught.message });
    }
  };

  const renderable = upload.status === 'read' && upload.file.kind !== 'text' ? upload.file : null;

  if (upload.status === 'pasting') {
    const add = () => {
      const made = textFile(upload.name, upload.text);
      if (made.ok) void keep(made.file);
      else setUpload({ ...upload, reason: made.reason });
    };
    return (
      <div className="upload">
        <label className="field">
          <span>Name</span>
          <input value={upload.name} onChange={(event) => setUpload({ ...upload, name: event.target.value, reason: null })} />
        </label>
        <label className="field">
          <span>Text</span>
          <textarea
            rows={8}
            value={upload.text}
            onChange={(event) => setUpload({ ...upload, text: event.target.value, reason: null })}
            placeholder="Projects, results, notes: anything a skill may use as facts about you"
          />
        </label>
        {upload.reason !== null && <p role="alert">{upload.reason}</p>}
        <div className="actions">
          <button type="button" className="primary" onClick={add}>
            Add to the library
          </button>
          <button type="button" className="quiet" onClick={() => setUpload({ status: 'idle' })}>
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="upload">
      <div className="actions">
        <label className="file-pick">
          <span>{takesText ? 'Upload PDF, .txt or .md' : 'Upload a PDF'}</span>
          <input
            type="file"
            accept={takesText ? 'application/pdf,.pdf,text/plain,.txt,text/markdown,.md,.markdown' : 'application/pdf,.pdf'}
            onChange={(event) => {
              const picked = event.target.files?.[0];
              event.target.value = '';
              if (picked) void pick(picked);
            }}
          />
        </label>
        {takesText && (
          <button type="button" onClick={() => setUpload({ status: 'pasting', name: 'Notes', text: '', reason: null })}>
            Paste text
          </button>
        )}
      </div>
      {upload.status === 'reading' && <p role="status">Reading the file…</p>}
      {upload.status === 'failed' && <p role="alert">This file cannot be added: {upload.reason}</p>}
      {upload.status === 'read' && (
        <div>
          {upload.notice !== null && (
            <p className="upload-notice" role="note">
              {upload.notice}
            </p>
          )}
          <p role="status">
            Read {upload.file.fileName}
            {upload.pages !== null && ` (${upload.pages} ${upload.pages === 1 ? 'page' : 'pages'})`} as{' '}
            {KIND_TEXT[upload.file.kind].label.toLowerCase()}. Check it below, then add it to the library.
          </p>
          {pdfKinds && upload.source.kind === 'pdf' && (
            <label className="field">
              <span>Read as</span>
              <select value={upload.file.kind} onChange={(event) => void read(upload.source, event.target.value as Kind)}>
                {Object.entries(KIND_TEXT).map(([value, { label, hint }]) => (
                  <option key={value} value={value}>
                    {label}: {hint}
                  </option>
                ))}
              </select>
            </label>
          )}
          {preview(upload.file)}
          <div className="actions">
            <button type="button" className="primary" onClick={() => void keep(upload.file)}>
              {upload.notice === null ? 'Add to the library' : `Add as a ${KIND_TEXT[upload.file.kind].label.toLowerCase()}`}
            </button>
            {renderable !== null && (
              <button type="button" onClick={() => void openRendered(render(renderable))}>
                Open as the app will render it
              </button>
            )}
            <button type="button" className="quiet" onClick={() => setUpload({ status: 'idle' })}>
              Discard
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Reads the source as the given kind, or for a PDF without one, as what it looks like. */
async function readSource(
  source: Source,
  as: Kind | null,
): Promise<{ ok: true; file: NewFile; pages: number | null; notice: string | null } | { ok: false; reason: string }> {
  if (source.kind === 'text') {
    const made = textFile(source.name, source.text);
    return made.ok ? { ...made, pages: null, notice: null } : made;
  }
  const { name, data } = source;
  if (as === 'text') {
    const read = await readPdfText(data, browserPdfJs);
    if (!read.ok) return read;
    const made = textFile(name, read.text);
    return made.ok ? { ...made, pages: read.pages, notice: null } : made;
  }
  const fonts = await loadFonts();
  if (as === null) {
    const read = await importPdf(data, name, browserPdfJs, fonts);
    return read.ok ? { ok: true, file: newFile(read), pages: read.pages, notice: null } : read;
  }
  const read = await importPdfAs(data, name, as, browserPdfJs, fonts);
  if (read.ok) return { ok: true, file: newFile(read), pages: read.pages, notice: null };
  if (read.other === null) return as === 'letter' ? letterAsText(source, read.reason) : read;
  // Read as what it is, with why: a letter put where a CV goes, for example.
  const asked = KIND_TEXT[as].label.toLowerCase();
  const other = KIND_TEXT[read.other.kind].label.toLowerCase();
  return {
    ok: true,
    file: newFile(read.other),
    pages: read.other.pages,
    notice: `This file does not read as a ${asked}: ${read.reason} It reads as a ${other}, so it is shown as one below.`,
  };
}

function newFile(read: ImportedPdf): NewFile {
  return read.kind === 'cv' ? { kind: 'cv', ...read.document } : { kind: 'letter', ...read.document };
}

export function preview(file: NewFile): ReactNode {
  if (file.kind === 'text') return <pre className="text-preview">{file.text}</pre>;
  return file.kind === 'cv' ? <DocumentPreview document={file.document} /> : <LetterPreview document={file.document} />;
}

export async function render(file: Exclude<NewFile, { kind: 'text' }>): Promise<Uint8Array> {
  const fonts = await loadFonts();
  return file.kind === 'cv' ? renderDocument(file.document, file.style, fonts) : renderLetter(file.document, file.style, fonts);
}

/** Re-renders the document in its read design, so the user can compare it with the original. */
export async function openRendered(rendering: Promise<Uint8Array>) {
  const pdf = await rendering;
  const url = URL.createObjectURL(new Blob([new Uint8Array(pdf)], { type: 'application/pdf' }));
  window.open(url, '_blank', 'noopener');
  // The new tab has loaded the PDF by then; the URL is not needed after that.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/**
 * A sample letter that reads neither as a letter nor as a document, such as one in columns, still
 * gives its voice: it is offered as text, which keeps no design (PROJECT.md §10.3).
 */
async function letterAsText(
  source: Extract<Source, { kind: 'pdf' }>,
  reason: string,
): Promise<{ ok: true; file: NewFile; pages: number | null; notice: string } | { ok: false; reason: string }> {
  const read = await readPdfText(source.data, browserPdfJs);
  if (!read.ok) return { ok: false, reason };
  const made = textFile(source.name, read.text);
  if (!made.ok) return made;
  return {
    ...made,
    pages: read.pages,
    notice: `This file does not read as a letter with its design: ${reason} It is read as text instead: the letter takes its voice, in a neutral design.`,
  };
}
