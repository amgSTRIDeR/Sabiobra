import { type FormRegistry, showField } from '@sabiobra/browser-tools';
import { type FormShowResult, formShowRequestSchema } from '@sabiobra/contracts';

// Injected when the user clicks a field's name in the Side Panel; reads the request once and writes nothing.
export default defineUnlistedScript((): FormShowResult => {
  const world = globalThis as { __sabiobraForm?: FormRegistry; __sabiobraShowRequest?: unknown };
  const request = formShowRequestSchema.safeParse(world.__sabiobraShowRequest);
  delete world.__sabiobraShowRequest;
  if (!request.success) return 'page_changed';
  return showField(world.__sabiobraForm, request.data);
});
