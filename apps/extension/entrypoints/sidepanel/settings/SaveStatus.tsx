import type { AutosaveState } from '@/utils/autosave';

/**
 * The quiet line by an editor that saves as the user types (plan N3): saving, saved, or why a value
 * is not saved; Undo goes back to how it was when the editor opened.
 */
export function SaveStatus(props: { state: AutosaveState; onUndo: () => void }) {
  const { state, onUndo } = props;
  if (state.status === 'idle' && !state.canUndo) return null;
  const problem = state.status === 'invalid' || state.status === 'failed';
  return (
    <p className={problem ? 'save-status save-problem' : 'save-status'} role={problem ? 'alert' : 'status'}>
      <span>
        {problem
          ? state.message
          : state.status === 'pending' || state.status === 'saving'
            ? 'Saving…'
            : state.status === 'saved'
              ? 'Saved'
              : ''}
      </span>
      {state.canUndo && (
        <button type="button" className="quiet save-undo" onClick={onUndo}>
          Undo
        </button>
      )}
    </p>
  );
}
