import type { TextareaHTMLAttributes } from 'react';

/**
 * A text field for a list of facts, one per line (About me): it grows with its text, and each fact
 * is a zone with a mark in the margin and a hairline above it, so a long fact that wraps still reads
 * as one. The zones are drawn by a copy of the text behind the field, wrapped the same way; the
 * placeholder's lines get faint zones too, to show the pattern before anything is written.
 */
export function FactsField(props: TextareaHTMLAttributes<HTMLTextAreaElement> & { value: string; placeholder: string }) {
  const { value, placeholder, className, ...rest } = props;
  const shown = value === '' ? placeholder : value;
  return (
    <div className="facts">
      <div className={value === '' ? 'facts-zones facts-placeholder' : 'facts-zones'} aria-hidden="true">
        {shown.split('\n').map((line, index) => (
          // A copy of the text, line by line, redrawn on every change: the position is the key.
          // biome-ignore lint/suspicious/noArrayIndexKey: lines have no identity of their own.
          <div key={index} className="fact-zone" data-blank={line.trim() === '' ? '' : undefined}>
            {/* A zero-width space gives an empty line its height, as in the field. */}
            {`${line}\u200b`}
          </div>
        ))}
      </div>
      <textarea
        {...rest}
        value={value}
        placeholder={placeholder}
        className={['facts-input', 'auto-grow', className].filter(Boolean).join(' ')}
      />
    </div>
  );
}
