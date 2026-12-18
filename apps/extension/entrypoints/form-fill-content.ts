import { fillForm, type FormRegistry } from '@sabiobra/browser-tools';
import { type FormFillResult, formFillRequestSchema } from '@sabiobra/contracts';

// Injected right after the Side Panel put the approved request in this isolated world; it is read once.
export default defineUnlistedScript(async (): Promise<FormFillResult> => {
  const world = globalThis as { __sabiobraForm?: FormRegistry; __sabiobraFillRequest?: unknown };
  const request = formFillRequestSchema.safeParse(world.__sabiobraFillRequest);
  delete world.__sabiobraFillRequest;
  if (!request.success) return { status: 'invalid' };
  return fillForm(world.__sabiobraForm, request.data);
});
