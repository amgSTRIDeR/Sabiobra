import type { ReactNode } from 'react';

/**
 * An editor shown as a step of the setup wizard (ADR 0011): the wizard gives the heading and why,
 * and the editor's own Save moves on. Without it, the editor is its usual Profile section.
 */
export type SetupStep = {
  /** The Save button's text, such as "Save and continue". */
  saveLabel: string;
  /** After a save, or at once when nothing changed. */
  onSaved: () => void;
  /** Skip and Back, after the Save button. */
  actions: ReactNode;
};
