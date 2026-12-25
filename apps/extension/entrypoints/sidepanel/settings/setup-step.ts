import type { ReactNode } from 'react';

/**
 * An editor shown as a step of the setup wizard (ADR 0011): the wizard gives the heading and why.
 * The editor saves as the user types (plan N3); its Continue saves what waits and moves on.
 * Without it, the editor is its usual Profile section.
 */
export type SetupStep = {
  /** "Continue", or "Finish" on the last step. */
  continueLabel: string;
  onContinue: () => void;
  /** Back, after the Continue button. */
  actions: ReactNode;
};
