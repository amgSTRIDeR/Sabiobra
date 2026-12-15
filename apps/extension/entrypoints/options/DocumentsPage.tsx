import { useState } from 'react';
import { MAX_GENERAL_INSTRUCTION_LENGTH, MAX_TRACK_INSTRUCTIONS_LENGTH, type DocumentLibrary, type LibraryDocument, type Track } from '@sabiobra/contracts';
import { importDocument, renderDocument } from '@sabiobra/documents';
import { browserPdfJs, loadFonts } from '@sabiobra/documents/browser';
import { addTrack, removeTrack, renameTrack, TrackEditError, updateTrack } from '@/utils/track-edit';
import { DocumentPreview } from './DocumentPreview';
import { useDocumentLibrary } from './use-document-library';

type Save = (library: DocumentLibrary) => Promise<void>;

/** Options → Documents: tracks with their base CV and instructions, and the general instruction (ADR 0003). */
export function DocumentsPage() {
  const { state, save } = useDocumentLibrary();
  const [newName, setNewName] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (state.status === 'loading') return <p role="status">Loading documents…</p>;
  if (state.status === 'unreadable') {
    return (
      <p role="alert">
        Your saved documents could not be read. They were left unchanged; nothing here can be edited until this is resolved.
      </p>
    );
  }
  const { library } = state;

  // Edits that break a library rule are shown; anything else is a bug and is not hidden.
  const apply = async (change: () => DocumentLibrary) => {
    try {
      const next = change();
      setError(null);
      await save(next);
      return true;
    } catch (caught) {
      if (!(caught instanceof TrackEditError)) throw caught;
      setError(caught.message);
      return false;
    }
  };

  return (
    <section aria-labelledby="documents-heading">
      <h2 id="documents-heading">Documents</h2>
      <p>
        Your base CVs by track (the kind of role you apply for) and your instructions for adapting them. Everything stays on
        this computer.
      </p>

      <InstructionEditor
        label="General instruction — applies to every track"
        saved={library.generalInstruction}
        max={MAX_GENERAL_INSTRUCTION_LENGTH}
        rows={10}
        onSave={(text) => save({ ...library, generalInstruction: text })}
      />

      <h3>Tracks</h3>
      {library.tracks.length === 0 && <p>No tracks yet. Add one per kind of role, for example "Backend Engineer (Python)".</p>}
      {library.tracks.map((track) => (
        <TrackCard key={track.id} track={track} library={library} save={save} apply={apply} />
      ))}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void apply(() => addTrack(library, newName)).then((added) => added && setNewName(''));
        }}
      >
        <input
          type="text"
          value={newName}
          onChange={(event) => setNewName(event.target.value)}
          maxLength={100}
          placeholder="Backend Engineer (Python)"
          aria-label="New track name"
        />{' '}
        <button type="submit">Add track</button>
      </form>
      {error !== null && <p role="alert">{error}</p>}
    </section>
  );
}

function InstructionEditor(props: { label: string; saved: string; max: number; rows: number; onSave: (text: string) => Promise<void> }) {
  const [text, setText] = useState(props.saved);
  const dirty = text !== props.saved;
  return (
    <div>
      <label>
        {props.label}
        <textarea value={text} onChange={(event) => setText(event.target.value)} maxLength={props.max} rows={props.rows} />
      </label>
      <small>
        {text.length}/{props.max}
      </small>{' '}
      <button type="button" disabled={!dirty} onClick={() => void props.onSave(text)}>
        {dirty ? 'Save instruction' : 'Saved'}
      </button>
    </div>
  );
}

type Upload = { status: 'idle' } | { status: 'reading' } | { status: 'read'; document: LibraryDocument; pages: number } | { status: 'failed'; reason: string };

function TrackCard(props: { track: Track; library: DocumentLibrary; save: Save; apply: (change: () => DocumentLibrary) => Promise<boolean> }) {
  const { track, library, save, apply } = props;
  const [name, setName] = useState(track.name);
  const [upload, setUpload] = useState<Upload>({ status: 'idle' });

  const readFile = async (file: File) => {
    setUpload({ status: 'reading' });
    const result = await importDocument(new Uint8Array(await file.arrayBuffer()), file.name, browserPdfJs, await loadFonts());
    setUpload(result.ok ? { status: 'read', document: result.document, pages: result.pages } : { status: 'failed', reason: result.reason });
  };

  const remove = () => {
    if (window.confirm(`Delete the track "${track.name}" with its CV and instructions?`)) void save(removeTrack(library, track.id));
  };

  return (
    <article className="track" aria-label={track.name}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void apply(() => renameTrack(library, track.id, name));
        }}
      >
        <input type="text" value={name} onChange={(event) => setName(event.target.value)} maxLength={100} aria-label="Track name" />{' '}
        <button type="submit" disabled={name === track.name}>
          Rename
        </button>{' '}
        <button type="button" onClick={remove}>
          Delete track
        </button>
      </form>

      <h4>Base CV</h4>
      {track.cv === null ? <p>No CV yet.</p> : <SavedDocument document={track.cv} onRemove={() => void save(updateTrack(library, track.id, { cv: null }))} />}
      <label>
        {track.cv === null ? 'Upload a CV (PDF, one column)' : 'Replace with another PDF'}{' '}
        <input
          type="file"
          accept="application/pdf,.pdf"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void readFile(file);
          }}
        />
      </label>
      {upload.status === 'reading' && <p role="status">Reading the PDF…</p>}
      {upload.status === 'failed' && <p role="alert">This PDF cannot be used: {upload.reason}</p>}
      {upload.status === 'read' && (
        <div>
          <p role="status">
            Read {upload.document.fileName} ({upload.pages} {upload.pages === 1 ? 'page' : 'pages'}). Check the text below, then
            keep it as this track's CV.
          </p>
          <DocumentPreview document={upload.document.document} />
          <button type="button" onClick={() => void save(updateTrack(library, track.id, { cv: upload.document })).then(() => setUpload({ status: 'idle' }))}>
            Use as base CV
          </button>{' '}
          <button type="button" onClick={() => void openRendered(upload.document)}>
            Open as the app will render it
          </button>{' '}
          <button type="button" onClick={() => setUpload({ status: 'idle' })}>
            Discard
          </button>
        </div>
      )}

      <InstructionEditor
        label="Track instructions"
        saved={track.instructions}
        max={MAX_TRACK_INSTRUCTIONS_LENGTH}
        rows={4}
        onSave={(text) => save(updateTrack(library, track.id, { instructions: text }))}
      />
    </article>
  );
}

function SavedDocument(props: { document: LibraryDocument; onRemove: () => void }) {
  return (
    <details>
      <summary>{props.document.fileName}</summary>
      <DocumentPreview document={props.document.document} />
      <button type="button" onClick={() => void openRendered(props.document)}>
        Open as the app will render it
      </button>{' '}
      <button type="button" onClick={props.onRemove}>
        Remove CV
      </button>
    </details>
  );
}

/** Re-renders the document in its read design, so the user can compare it with the original. */
async function openRendered(document: LibraryDocument) {
  const pdf = await renderDocument(document.document, document.style, await loadFonts());
  const url = URL.createObjectURL(new Blob([new Uint8Array(pdf)], { type: 'application/pdf' }));
  window.open(url, '_blank', 'noopener');
  // The new tab has loaded the PDF by then; the URL is not needed after that.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
