import { useState, type ReactNode } from 'react';
import type { LibraryFile } from '@sabiobra/contracts';
import { importDocument, importLetter, renderDocument, renderLetter } from '@sabiobra/documents';
import { browserPdfJs, loadFonts } from '@sabiobra/documents/browser';
import { type addFile, LibraryEditError } from '@/utils/library-edit';
import { DocumentPreview, LetterPreview } from './DocumentPreview';

export type Kind = LibraryFile['kind'];
export type NewFile = Parameters<typeof addFile>[1];

/** How a PDF is read, named for any use, not only for job applications (ADR 0009). */
export const KIND_TEXT: Record<Kind, { label: string; hint: string }> = {
  cv: { label: 'Document', hint: 'sections and entries, such as a CV' },
  letter: { label: 'Letter', hint: 'a letter, such as a cover letter' },
};

type UploadState =
  | { status: 'idle' }
  | { status: 'reading' }
  | { status: 'read'; file: NewFile; pages: number }
  | { status: 'failed'; reason: string };

/**
 * Reads a PDF and shows what was read; it joins the library only when the user keeps it. A fixed
 * kind reads it as a skill needs it; without one, the user says how to read it.
 */
export function Upload(props: { kind: Kind | null; onAdd: (file: NewFile) => Promise<void> }) {
  const { onAdd } = props;
  const [upload, setUpload] = useState<UploadState>({ status: 'idle' });
  const [chosen, setChosen] = useState<Kind>('cv');
  const kind = props.kind ?? chosen;

  const readFile = async (picked: File) => {
    setUpload({ status: 'reading' });
    const data = new Uint8Array(await picked.arrayBuffer());
    const fonts = await loadFonts();
    const result =
      kind === 'cv'
        ? await importDocument(data, picked.name, browserPdfJs, fonts).then((read) =>
            read.ok ? { ...read, file: { kind, ...read.document } satisfies NewFile } : read,
          )
        : await importLetter(data, picked.name, browserPdfJs, fonts).then((read) =>
            read.ok ? { ...read, file: { kind, ...read.document } satisfies NewFile } : read,
          );
    setUpload(
      result.ok ? { status: 'read', file: result.file, pages: result.pages } : { status: 'failed', reason: result.reason },
    );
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

  return (
    <div>
      {props.kind === null && (
        <label className="field">
          <span>Read as</span>
          <select value={chosen} onChange={(event) => setChosen(event.target.value as Kind)}>
            {Object.entries(KIND_TEXT).map(([value, { label, hint }]) => (
              <option key={value} value={value}>
                {label}: {hint}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="field">
        <span>Upload a PDF (one column)</span>
        <input
          type="file"
          accept="application/pdf,.pdf"
          onChange={(event) => {
            const picked = event.target.files?.[0];
            event.target.value = '';
            if (picked) void readFile(picked);
          }}
        />
      </label>
      {upload.status === 'reading' && <p role="status">Reading the PDF…</p>}
      {upload.status === 'failed' && <p role="alert">This PDF cannot be added: {upload.reason}</p>}
      {upload.status === 'read' && (
        <div>
          <p role="status">
            Read {upload.file.fileName} ({upload.pages} {upload.pages === 1 ? 'page' : 'pages'}). Check the text below, then add
            it to the library.
          </p>
          {preview(upload.file)}
          <button type="button" className="primary" onClick={() => void keep(upload.file)}>
            Add to the library
          </button>{' '}
          <button type="button" onClick={() => void openRendered(render(upload.file))}>
            Open as the app will render it
          </button>{' '}
          <button type="button" onClick={() => setUpload({ status: 'idle' })}>
            Discard
          </button>
        </div>
      )}
    </div>
  );
}

export function preview(file: NewFile): ReactNode {
  return file.kind === 'cv' ? <DocumentPreview document={file.document} /> : <LetterPreview document={file.document} />;
}

export async function render(file: NewFile): Promise<Uint8Array> {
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
