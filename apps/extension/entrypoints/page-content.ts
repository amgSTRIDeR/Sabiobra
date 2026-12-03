import { capturePage } from '@sabiobra/browser-tools';

// Conservative S0 bound (~3k tokens) so a capture fits a small model's context;
// budgets per model are tuned in S1 (PROJECT.md §7.2).
const LIMITS = { maxBlocks: 300, maxBlockChars: 2_000, maxTotalChars: 12_000 };

// Injected on demand from the Side Panel; the return value becomes the executeScript result.
export default defineUnlistedScript(() => capturePage(document, LIMITS));
