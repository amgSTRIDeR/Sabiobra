import {
  type FormFillResult,
  type FormInspection,
  formFillRequestSchema,
  formFillResultSchema,
  formPageInspectionSchema,
  type FormShowResult,
  formShowRequestSchema,
  formShowResultSchema,
} from '@sabiobra/contracts';
import type { FillApprovals, FillBinding } from './fill-approval';

export type FormExecuteScript = (injection: {
  target: { tabId: number; documentIds?: string[] };
  files?: string[];
  func?: (request: unknown) => void;
  args?: unknown[];
}) => Promise<Array<{ result?: unknown; documentId: string; frameId: number }>>;

/** A fixed message for the UI: Chrome's own may contain the page URL (PROJECT.md §13). */
export class FormAccessError extends Error {}

const CANNOT_READ =
  'Cannot read the form on this page. Click the Sabiobra toolbar icon or press its shortcut while on the page, then try again.';

/** Inspects the form of the tab's top document (PROJECT.md §10.6); the result is bound to that document. */
export async function inspectTabForm(
  exec: FormExecuteScript,
  tabId: number,
): Promise<{ binding: FillBinding; inspection: FormInspection }> {
  let injection: Awaited<ReturnType<FormExecuteScript>>[number] | undefined;
  try {
    [injection] = await exec({ target: { tabId }, files: ['/form-inspect-content.js'] });
  } catch (cause) {
    throw new FormAccessError(CANNOT_READ, { cause });
  }
  const parsed = formPageInspectionSchema.safeParse(injection?.result);
  if (!injection || !parsed.success) throw new FormAccessError('The page returned unexpected form data.');
  const { revision, inspection } = parsed.data;
  return {
    binding: { tabId, frameId: injection.frameId, documentId: injection.documentId, origin: inspection.origin, revision },
    inspection,
  };
}

/**
 * Writes what the user approved into the document it was approved for. Chrome refuses a document ID
 * that no longer exists, so a navigation in between ends as `page_changed` with nothing written.
 */
export async function fillTabForm(
  exec: FormExecuteScript,
  approvals: FillApprovals,
  approvalId: string,
  binding: FillBinding,
): Promise<FormFillResult> {
  const writes = approvals.consume(approvalId, binding);
  const request = formFillRequestSchema.parse({ revision: binding.revision, writes });
  const target = { tabId: binding.tabId, documentIds: [binding.documentId] };

  let result: unknown;
  try {
    await exec({ target, func: setFillRequest, args: [request] });
    [{ result } = { result: undefined }] = await exec({ target, files: ['/form-fill-content.js'] });
  } catch {
    return { status: 'page_changed' };
  }
  const parsed = formFillResultSchema.safeParse(result);
  if (!parsed.success) throw new FormAccessError('The page returned an unexpected fill result.');
  return parsed.data;
}

/** Runs in the page's isolated world, so it uses nothing from outside its own body. */
function setFillRequest(request: unknown): void {
  (globalThis as { __sabiobraFillRequest?: unknown }).__sabiobraFillRequest = request;
}

/**
 * Scrolls the inspected document to one field and outlines it (PROJECT.md §10.6). It writes nothing,
 * so it needs no approval; a page that went away, or any other answer, ends as `page_changed`.
 */
export async function showTabField(exec: FormExecuteScript, binding: FillBinding, fieldId: string): Promise<FormShowResult> {
  const request = formShowRequestSchema.parse({ revision: binding.revision, fieldId });
  const target = { tabId: binding.tabId, documentIds: [binding.documentId] };
  let result: unknown;
  try {
    await exec({ target, func: setShowRequest, args: [request] });
    [{ result } = { result: undefined }] = await exec({ target, files: ['/form-show-content.js'] });
  } catch {
    return 'page_changed';
  }
  const parsed = formShowResultSchema.safeParse(result);
  return parsed.success ? parsed.data : 'page_changed';
}

/** Runs in the page's isolated world, so it uses nothing from outside its own body. */
function setShowRequest(request: unknown): void {
  (globalThis as { __sabiobraShowRequest?: unknown }).__sabiobraShowRequest = request;
}
