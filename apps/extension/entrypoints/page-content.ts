import { capturePage, DEFAULT_CAPTURE_LIMITS } from '@sabiobra/browser-tools';

// Injected on demand from the Side Panel; the return value becomes the executeScript result.
export default defineUnlistedScript(() => capturePage(document, DEFAULT_CAPTURE_LIMITS));
