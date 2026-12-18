import type { FormFillWrite } from '@sabiobra/contracts';

/** Where an approved fill may happen: one frame of one document in one tab, as it was inspected. */
export interface FillBinding {
  tabId: number;
  frameId: number;
  documentId: string;
  origin: string;
  revision: string;
}

/** No approval for this fill; the UI asks the user to review and approve again (`APPROVAL_REQUIRED`). */
export class ApprovalError extends Error {}

/**
 * The Policy Engine part of Autofill (PROJECT.md §10.6, §12): the side panel writes to a page only
 * what the user approved, once, and only where they saw it. One approval is pending at a time.
 */
export class FillApprovals {
  #pending: { id: string; binding: FillBinding; writes: FormFillWrite[] } | null = null;

  approve(binding: FillBinding, writes: FormFillWrite[]): string {
    if (writes.length === 0) throw new ApprovalError('Nothing to fill.');
    const id = crypto.randomUUID();
    this.#pending = { id, binding: { ...binding }, writes: writes.map((write) => ({ ...write })) };
    return id;
  }

  /** The approved writes. A known ID is spent whether or not the page matches. */
  consume(id: string, binding: FillBinding): FormFillWrite[] {
    const pending = this.#pending;
    if (!pending || pending.id !== id) throw new ApprovalError('This approval is no longer valid. Review the form again.');
    this.#pending = null;
    if (!sameBinding(pending.binding, binding)) {
      throw new ApprovalError('The approval does not match this page. Review the form again.');
    }
    return pending.writes;
  }
}

function sameBinding(a: FillBinding, b: FillBinding): boolean {
  return (
    a.tabId === b.tabId &&
    a.frameId === b.frameId &&
    a.documentId === b.documentId &&
    a.origin === b.origin &&
    a.revision === b.revision
  );
}
