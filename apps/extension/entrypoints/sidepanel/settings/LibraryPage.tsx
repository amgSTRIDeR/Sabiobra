import { useState, type ReactNode } from 'react';
import { MAX_LIBRARY_FILES, type DocumentLibrary, type LibraryFile } from '@sabiobra/contracts';
import { importDocument, importLetter, renderDocument, renderLetter } from '@sabiobra/documents';
import { browserPdfJs, loadFonts } from '@sabiobra/documents/browser';
import { addFile, LibraryEditError, removeFile } from '@/utils/library-edit';
import { DocumentPreview, LetterPreview } from './DocumentPreview';
import type { DocumentLibraryState } from './use-document-library';
import { ConfirmButton } from './ConfirmButton';

type Kind = LibraryFile['kind'];
type NewFile = Parameters<typeof addFile>[1];

const KINDS: { kind: Kind; title: string; noun: string; empty: string }[] = [
  { kind: 'cv', title: 'CVs', noun: 'CV', empty: 'No CVs yet. Upload one per kind of role you apply for.' },
  { kind: 'letter', title: 'Cover letters', noun: 'cover letter', empty: 'No cover letters yet.' },
];

/** Settings → Library: the user's CV and cover letter PDFs, shared by all skills (ADR 0004, decision 5). */
export function LibraryPage(props: { state: DocumentLibraryState; save: (library: DocumentLibrary) => Promise<void> }) {
  const { state, save } = props;

  if (state.status === 'loading') return <p role="status">Loading the library…</p>;
  if (state.status === 'unreadable') {
    return (
      <p role="alert">
        Your saved library could not be read. It was left unchanged; nothing here can be edited until this is resolved.
      </p>
    );
  }
  const { library, outdated } = state;

  return (
    <section aria-labelledby="library-heading">
      <h2 id="library-heading">Library</h2>
      <p>
        Your CVs and cover letters as PDFs. Skills use them as the base for new documents; the files themselves are never changed.
        Everything stays on this computer. At most {MAX_LIBRARY_FILES} files.
      </p>
      {outdated && (
        <p role="alert">
          The library has a new format: tracks and general instructions are gone. Upload your files again; your first upload
          replaces the old library. Put your instructions into skills.
        </p>
      )}
      {KINDS.map(({ kind, title, noun, empty }) => {
        const files = library.files.filter((file) => file.kind === kind);
        return (
          <div key={kind}>
            <h3>{title}</h3>
            {files.length === 0 && <p>{empty}</p>}
            {files.map((file) => (
              <FileCard key={file.id} file={file} onRemove={() => save(removeFile(library, file.id))} />
            ))}
            <Upload kind={kind} noun={noun} onAdd={(file) => save(addFile(library, file))} />
          </div>
        );
      })}
    </section>
  );
}

function FileCard(props: { file: LibraryFile; onRemove: () => Promise<void> }) {
  const { file, onRemove } = props;
  return (
    <details className="library-file">
      <summary>{file.fileName}</summary>
      {preview(file)}
      <button type="button" onClick={() => void openRendered(render(file))}>
        Open as the app will render it
      </button>{' '}
      {/* Skills that use the file stay; they report the missing file before a run. */}
      <ConfirmButton
        label="Delete"
        question={`Delete "${file.fileName}"? Skills that use it will need another file.`}
        onConfirm={() => void onRemove()}
      />
    </details>
  );
}

type UploadState =
  | { status: 'idle' }
  | { status: 'reading' }
  | { status: 'read'; file: NewFile; pages: number }
  | { status: 'failed'; reason: string };

/** Reads a PDF and shows what was read; it joins the library only when the user keeps it. */
function Upload(props: { kind: Kind; noun: string; onAdd: (file: NewFile) => Promise<void> }) {
  const { kind, noun, onAdd } = props;
  const [upload, setUpload] = useState<UploadState>({ status: 'idle' });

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
      <label>
        Upload a {noun} (PDF, one column){' '}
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
          <button type="button" onClick={() => void keep(upload.file)}>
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

function preview(file: NewFile): ReactNode {
  return file.kind === 'cv' ? <DocumentPreview document={file.document} /> : <LetterPreview document={file.document} />;
}

async function render(file: NewFile): Promise<Uint8Array> {
  const fonts = await loadFonts();
  return file.kind === 'cv' ? renderDocument(file.document, file.style, fonts) : renderLetter(file.document, file.style, fonts);
}

/** Re-renders the document in its read design, so the user can compare it with the original. */
async function openRendered(rendering: Promise<Uint8Array>) {
  const pdf = await rendering;
  const url = URL.createObjectURL(new Blob([new Uint8Array(pdf)], { type: 'application/pdf' }));
  window.open(url, '_blank', 'noopener');
  // The new tab has loaded the PDF by then; the URL is not needed after that.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
