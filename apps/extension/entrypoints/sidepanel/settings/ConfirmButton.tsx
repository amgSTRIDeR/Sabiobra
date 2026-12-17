import { useState } from 'react';

/**
 * A button that asks once more in place before it acts: the side panel cannot rely on
 * window.confirm, so the question and its answers replace the button until one is clicked.
 */
export function ConfirmButton(props: { label: string; question: string; onConfirm: () => void }) {
  const { label, question, onConfirm } = props;
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  }
  return (
    <span className="confirm">
      <span>{question}</span>{' '}
      <button
        type="button"
        className="danger"
        onClick={() => {
          setAsking(false);
          onConfirm();
        }}
      >
        {label}
      </button>{' '}
      <button type="button" className="quiet" onClick={() => setAsking(false)}>
        Cancel
      </button>
    </span>
  );
}
