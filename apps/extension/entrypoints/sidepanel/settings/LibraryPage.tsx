import { MAX_LIBRARY_FILES, type DocumentLibrary, type LibraryFile } from '@sabiobra/contracts';
import { addFile, removeFile } from '@/utils/library-edit';
import { ConfirmButton } from './ConfirmButton';
import { KIND_TEXT, openRendered, preview, render, Upload } from './Upload';
import type { DocumentLibraryState } from './use-document-library';

/** Settings → Library: one list of the user's PDFs, shared by all skills (ADR 0004 decision 5, ADR 0009). */
export function LibraryPage(props: {
  state: DocumentLibraryState;
  save: (library: DocumentLibrary) => Promise<void>;
  /** In the setup wizard, which gives the heading and why: the files and the upload only. */
  inSetup?: boolean;
}) {
  const { state, save, inSetup = false } = props;

  if (state.status === 'loading') return <p role="status">Loading the library…</p>;
  if (state.status === 'unreadable') {
    return (
      <p role="alert">
        Your saved library could not be read. It was left unchanged; nothing here can be edited until this is resolved.
      </p>
    );
  }
  const { library, outdated } = state;

  const files = (
    <>
      {outdated && (
        <p role="alert">
          The library has a new format: tracks and general instructions are gone. Upload your files again; your first upload
          replaces the old library. Put your instructions into skills.
        </p>
      )}
      {library.files.length === 0 && <p>No files yet.</p>}
      {library.files.map((file) => (
        <FileCard key={file.id} file={file} onRemove={() => save(removeFile(library, file.id))} />
      ))}
      <fieldset>
        <legend>Add a file</legend>
        <Upload kind={null} onAdd={(file) => save(addFile(library, file))} />
      </fieldset>
    </>
  );
  if (inSetup) return <div>{files}</div>;
  return (
    <section aria-labelledby="library-heading">
      <h2 id="library-heading">Library</h2>
      <p className="lead">
        Your files, shared by all skills: PDFs a skill starts from, and text it uses as more facts about you. Each skill picks its
        files, and you can add one from the skill too. Files are never changed and stay on this computer. At most{' '}
        {MAX_LIBRARY_FILES} files.
      </p>
      {files}
    </section>
  );
}

function FileCard(props: { file: LibraryFile; onRemove: () => Promise<void> }) {
  const { file, onRemove } = props;
  return (
    <details className="library-file">
      <summary>
        {file.fileName} <small className="badge">{KIND_TEXT[file.kind].label}</small>
      </summary>
      {preview(file)}
      {file.kind !== 'text' && (
        <button type="button" onClick={() => void openRendered(render(file))}>
          Open as the app will render it
        </button>
      )}{' '}
      {/* Skills that use the file stay; they report the missing file before a run. */}
      <ConfirmButton
        label="Delete"
        question={`Delete "${file.fileName}"? Skills that use it will need another file.`}
        onConfirm={() => void onRemove()}
      />
    </details>
  );
}
