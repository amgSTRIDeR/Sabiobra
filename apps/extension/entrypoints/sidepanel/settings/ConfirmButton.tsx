import { useState } from 'react';

/**
 * A button that asks once more in place before it acts: the side panel cannot rely on
 * window.confirm, so the question and its answers replace the button until one is clicked.
 * With `icon`, the button is a quiet ×, named by `label` for screen readers.
 */
export function ConfirmButton(props: {
  label: string;
  question: string;
  onConfirm: () => void;
  icon?: boolean;
  className?: string;
}) {
  const { label, question, onConfirm, icon = false, className } = props;
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <span className={className}>
        <button
          type="button"
          className={icon ? 'quiet icon' : undefined}
          aria-label={icon ? label : undefined}
          title={icon ? label : undefined}
          onClick={() => setAsking(true)}
        >
          {icon ? '×' : label}
        </button>
      </span>
    );
  }
  return (
    <span className={`confirm${className ? ` ${className} asking` : ''}`}>
      <span>{question}</span>{' '}
      <button
        type="button"
        className="danger"
        onClick={() => {
          setAsking(false);
          onConfirm();
        }}
      >
        {icon ? 'Delete' : label}
      </button>{' '}
      <button type="button" className="quiet" onClick={() => setAsking(false)}>
        Cancel
      </button>
    </span>
  );
}
