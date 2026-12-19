import type { ReactNode } from 'react';

/**
 * The panel's header, the same on every tab: what the panel may read on this tab and what a skill
 * will read there. Chrome shows the name and the logo above the panel, so the header does not
 * repeat them (docs/design/side-panel.md).
 */
export function Header(props: { children: ReactNode }) {
  return <header className="header">{props.children}</header>;
}

const HINTS = {
  page: 'select text to narrow it',
  selection: 'clear it to use the whole page',
} as const;

/** What a skill will read: a sentence, not a control, since the selection on the page decides it. */
export function ScopeLine(props: { selected: boolean }) {
  const { selected } = props;
  return (
    <p className="scope-line" role="status">
      Runs on{' '}
      <strong className={selected ? 'scope-value scope-selected' : 'scope-value'}>
        {selected ? 'the selected text' : 'the whole page'}
      </strong>
      <span className="scope-hint">· {selected ? HINTS.selection : HINTS.page}</span>
    </p>
  );
}
