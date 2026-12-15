import { useState, type ReactNode } from 'react';
import {
  MAX_GENERAL_INSTRUCTION_LENGTH,
  MAX_TRACK_INSTRUCTIONS_LENGTH,
  type DocumentLibrary,
  type Track,
} from '@sabiobra/contracts';
import { importDocument, importLetter, renderDocument, renderLetter, type ImportResult } from '@sabiobra/documents';
import { browserPdfJs, loadFonts } from '@sabiobra/documents/browser';
import { addTrack, removeTrack, renameTrack, TrackEditError, updateTrack } from '@/utils/track-edit';
import { DocumentPreview, LetterPreview } from './DocumentPreview';
import { useDocumentLibrary } from './use-document-library';

type Save = (library: DocumentLibrary) => Promise<void>;

const INSTRUCTION_PARTS: { part: keyof DocumentLibrary['instructions']; label: string; rows: number }[] = [
  { part: 'shared', label: 'For the CV and the cover letter: facts about you, what may and may not be embellished', rows: 10 },
  { part: 'cv', label: 'For the CV only: how to adapt it', rows: 6 },
  { part: 'letter', label: 'For the cover letter only: tone, length, phrases to avoid', rows: 6 },
];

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
        Your base CVs by track (the kind of role you apply for) and your instructions for adapting them. Everything stays on this
        computer.
      </p>

      <h3>General instructions — apply to every track</h3>
      <p>
        Each part is sent only to the steps that need it, which keeps every model request short. Steps the app does itself, such
        as analysing the job and naming the files, need no instruction.
      </p>
      {INSTRUCTION_PARTS.map(({ part, label, rows }) => {
        const others = Object.entries(library.instructions).reduce(
          (sum, [name, text]) => (name === part ? sum : sum + text.length),
          0,
        );
        return (
          <InstructionEditor
            key={part}
            label={label}
            saved={library.instructions[part]}
            max={MAX_GENERAL_INSTRUCTION_LENGTH - others}
            rows={rows}
            onSave={(text) => save({ ...library, instructions: { ...library.instructions, [part]: text } })}
          />
        );
      })}
      <small>Together at most {MAX_GENERAL_INSTRUCTION_LENGTH} characters.</small>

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

function InstructionEditor(props: {
  label: string;
  saved: string;
  max: number;
  rows: number;
  onSave: (text: string) => Promise<void>;
}) {
  const [text, setText] = useState(props.saved);
  const dirty = text !== props.saved;
  // The other parts may have grown since this one was typed: the limit is for all of them together.
  const over = text.length > props.max;
  return (
    <div>
      <label>
        {props.label}
        <textarea value={text} onChange={(event) => setText(event.target.value)} maxLength={props.max} rows={props.rows} />
      </label>
      <small role={over ? 'alert' : undefined}>
        {text.length}/{props.max}
        {over && ' — too long: shorten this or another part'}
      </small>{' '}
      <button type="button" disabled={!dirty || over} onClick={() => void props.onSave(text)}>
        {dirty ? 'Save instruction' : 'Saved'}
      </button>
    </div>
  );
}

function TrackCard(props: {
  track: Track;
  library: DocumentLibrary;
  save: Save;
  apply: (change: () => DocumentLibrary) => Promise<boolean>;
}) {
  const { track, library, save, apply } = props;
  const [name, setName] = useState(track.name);

  const remove = () => {
    if (window.confirm(`Delete the track "${track.name}" with its documents and instructions?`))
      void save(removeTrack(library, track.id));
  };

  return (
    <article className="track" aria-label={track.name}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void apply(() => renameTrack(library, track.id, name));
        }}
      >
        <input
          type="text"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={100}
          aria-label="Track name"
        />{' '}
        <button type="submit" disabled={name === track.name}>
          Rename
        </button>{' '}
        <button type="button" onClick={remove}>
          Delete track
        </button>
      </form>

      <DocumentSlot
        title="Base CV"
        noun="CV"
        saved={track.cv}
        read={async (data, fileName) => importDocument(data, fileName, browserPdfJs, await loadFonts())}
        render={async (cv) => renderDocument(cv.document, cv.style, await loadFonts())}
        preview={(cv) => <DocumentPreview document={cv.document} />}
        onChange={(cv) => save(updateTrack(library, track.id, { cv }))}
      />
      <DocumentSlot
        title="Base cover letter"
        noun="letter"
        saved={track.letter}
        read={async (data, fileName) => importLetter(data, fileName, browserPdfJs, await loadFonts())}
        render={async (letter) => renderLetter(letter.document, letter.style, await loadFonts())}
        preview={(letter) => <LetterPreview document={letter.document} />}
        onChange={(letter) => save(updateTrack(library, track.id, { letter }))}
      />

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

type Upload<T> =
  | { status: 'idle' }
  | { status: 'reading' }
  | { status: 'read'; document: T; pages: number }
  | { status: 'failed'; reason: string };

/** One base document of a track: what is kept, and an upload that is checked before it replaces it. */
function DocumentSlot<T extends { fileName: string }>(props: {
  title: string;
  noun: string;
  saved: T | null;
  read: (data: Uint8Array, fileName: string) => Promise<ImportResult<T>>;
  render: (document: T) => Promise<Uint8Array>;
  preview: (document: T) => ReactNode;
  onChange: (document: T | null) => Promise<void>;
}) {
  const { title, noun, saved, read, render, preview, onChange } = props;
  const [upload, setUpload] = useState<Upload<T>>({ status: 'idle' });

  const readFile = async (file: File) => {
    setUpload({ status: 'reading' });
    const result = await read(new Uint8Array(await file.arrayBuffer()), file.name);
    setUpload(
      result.ok
        ? { status: 'read', document: result.document, pages: result.pages }
        : { status: 'failed', reason: result.reason },
    );
  };

  return (
    <div>
      <h4>{title}</h4>
      {saved === null ? (
        <p>No {noun} yet.</p>
      ) : (
        <details>
          <summary>{saved.fileName}</summary>
          {preview(saved)}
          <button type="button" onClick={() => void openRendered(render(saved))}>
            Open as the app will render it
          </button>{' '}
          <button type="button" onClick={() => void onChange(null)}>
            Remove {noun}
          </button>
        </details>
      )}
      <label>
        {saved === null ? `Upload a ${noun} (PDF, one column)` : 'Replace with another PDF'}{' '}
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
            keep it as this track's {noun}.
          </p>
          {preview(upload.document)}
          <button type="button" onClick={() => void onChange(upload.document).then(() => setUpload({ status: 'idle' }))}>
            Use as base {noun}
          </button>{' '}
          <button type="button" onClick={() => void openRendered(render(upload.document))}>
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

/** Re-renders the document in its read design, so the user can compare it with the original. */
async function openRendered(rendering: Promise<Uint8Array>) {
  const pdf = await rendering;
  const url = URL.createObjectURL(new Blob([new Uint8Array(pdf)], { type: 'application/pdf' }));
  window.open(url, '_blank', 'noopener');
  // The new tab has loaded the PDF by then; the URL is not needed after that.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
