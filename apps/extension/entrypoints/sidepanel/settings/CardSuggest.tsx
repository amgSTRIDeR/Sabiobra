import { useState } from 'react';
import type { FormCard } from '@sabiobra/contracts';
import { suggestFormFields } from '@sabiobra/text-writer';
import { addSuggestions, type SuggestionRow, suggestionRows } from '@/utils/card-suggest';
import { loadDocumentLibrary } from '@/utils/document-library';
import { libraryFileText } from '@/utils/library-text';
import { loadUserContext } from '@/utils/user-context';
import { failureText, useBackgroundModel } from './use-background-model';

type State =
  | { status: 'idle' }
  | { status: 'running'; controller: AbortController }
  | { status: 'proposed'; rows: SuggestionRow[]; ticked: boolean[] }
  | { status: 'message'; text: string; alert: boolean };

/**
 * Autofill data → the model proposes values from Background and the library (ADR 0011): code keeps
 * only those their sources state, and the user ticks each. Nothing is saved until the user saves.
 */
export function CardSuggest(props: {
  draft: FormCard;
  /** In the setup wizard, the links or the other fields only. */
  part?: 'links' | 'fields' | undefined;
  onAdd: (next: FormCard) => void;
}) {
  const { draft, part, onAdd } = props;
  const model = useBackgroundModel();
  const [state, setState] = useState<State>({ status: 'idle' });

  const run = async () => {
    if (model === undefined) return;
    if ('missing' in model) {
      setState({ status: 'message', text: model.missing, alert: true });
      return;
    }
    const controller = new AbortController();
    setState({ status: 'running', controller });
    try {
      await model.checkAccess();
      const storage = browser.storage.local;
      const [context, library] = await Promise.all([loadUserContext(storage), loadDocumentLibrary(storage)]);
      const aboutMe = context.status === 'loaded' ? context.context.aboutMe : '';
      const files = library.status === 'loaded' ? library.library.files : [];
      if (aboutMe.trim() === '' && files.length === 0) {
        setState({ status: 'message', text: 'Background and Library are empty: there is nothing to read yet.', alert: false });
        return;
      }
      const documents = files.map((file) => ({ name: file.fileName, text: libraryFileText(file) }));
      const { fields } = await suggestFormFields(model.generate, { aboutMe, documents }, model.model, controller.signal);
      const rows = suggestionRows(draft, fields).filter(({ field }) =>
        part === 'links' ? field.kind === 'link' : part === 'fields' ? field.kind !== 'link' : true,
      );
      if (rows.length === 0) {
        setState({ status: 'message', text: 'Nothing new found in Background and Library.', alert: false });
        return;
      }
      setState({ status: 'proposed', rows, ticked: rows.map((row) => row.ticked) });
    } catch (error) {
      const text = failureText(error);
      setState(text === null ? { status: 'idle' } : { status: 'message', text, alert: true });
    }
  };

  if (state.status === 'proposed') {
    const chosen = state.rows.filter((_, index) => state.ticked[index]);
    return (
      <section className="tool-box" aria-label="Suggested values">
        <p className="tool-title">Found in Background and Library: tick the ones to use</p>
        {state.rows.map((row, index) => (
          <label key={`${row.label}:${row.value}`} className="proposed-fact">
            <input
              type="checkbox"
              checked={state.ticked[index]}
              onChange={(event) =>
                setState({ ...state, ticked: state.ticked.map((tick, i) => (i === index ? event.target.checked : tick)) })
              }
            />
            <span>
              {row.label}: {row.value}
              {row.now !== null && <small className="proposed-note"> · replaces {row.now}</small>}
            </span>
          </label>
        ))}
        <div className="actions">
          <button
            type="button"
            className="primary"
            disabled={chosen.length === 0}
            onClick={() => {
              onAdd(
                addSuggestions(
                  draft,
                  chosen.map((row) => row.field),
                ),
              );
              setState({ status: 'message', text: 'Added below: check them, then save.', alert: false });
            }}
          >
            {chosen.length > 1 ? `Use ${chosen.length} values` : 'Use'}
          </button>
          <button type="button" className="quiet" onClick={() => setState({ status: 'idle' })}>
            Cancel
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="tool-box">
      <p>
        <button type="button" disabled={state.status === 'running'} onClick={() => void run()}>
          {state.status === 'running' ? 'Reading…' : 'Suggest from Background'}
        </button>{' '}
        {state.status === 'running' && (
          <button type="button" className="quiet" onClick={() => state.controller.abort()}>
            Stop
          </button>
        )}
      </p>
      <small>
        Your model reads Background and the files in Library, the contacts of your CV included, and proposes values each source
        states. You tick which to use.
      </small>
      {state.status === 'message' && (
        <p role={state.alert ? 'alert' : 'status'}>
          <small>{state.text}</small>
        </p>
      )}
    </div>
  );
}
