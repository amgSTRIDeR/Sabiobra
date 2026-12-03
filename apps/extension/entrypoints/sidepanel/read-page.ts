import { pageCaptureSchema, type PageCapture } from '@sabiobra/contracts';

export class PageReadError extends Error {}

/** Captures the active tab. Access comes from activeTab, granted by clicking the extension action. */
export async function readActivePage(): Promise<PageCapture> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) throw new PageReadError('No active tab to read.');

  let result: unknown;
  try {
    const [injection] = await browser.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['/page-content.js'],
    });
    result = injection?.result;
  } catch (cause) {
    // Chrome's message may contain the page URL, so the UI shows a fixed text (PROJECT.md §13);
    // the original error is kept as the cause for the local DevTools console.
    throw new PageReadError(
      'Cannot read this page. Click the Sabiobra toolbar icon while on the page, then try again. Chrome internal pages cannot be read.',
      { cause },
    );
  }

  const parsed = pageCaptureSchema.safeParse(result);
  if (!parsed.success) throw new PageReadError('The page returned unexpected data.');
  return parsed.data;
}
