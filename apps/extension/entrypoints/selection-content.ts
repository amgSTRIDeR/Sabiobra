import { capturePage, DEFAULT_CAPTURE_LIMITS } from '@sabiobra/browser-tools';

// Like page-content, for the blocks the user selected only; the limits apply to the selection.
export default defineUnlistedScript(() => capturePage(document, DEFAULT_CAPTURE_LIMITS, 'selection'));
