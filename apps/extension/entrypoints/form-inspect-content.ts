import { type FormRegistry, inspectForm, registerForm } from '@sabiobra/browser-tools';
import type { FormPageInspection } from '@sabiobra/contracts';

// Injected on demand from the Side Panel. The registry stays in this isolated world, which the page
// cannot reach, until the next inspection or a navigation replaces it (PROJECT.md §10.6).
export default defineUnlistedScript((): FormPageInspection => {
  const inspected = inspectForm(document);
  const revision = crypto.randomUUID();
  (globalThis as { __sabiobraForm?: FormRegistry }).__sabiobraForm = registerForm(inspected, revision);
  return { revision, inspection: inspected.inspection };
});
