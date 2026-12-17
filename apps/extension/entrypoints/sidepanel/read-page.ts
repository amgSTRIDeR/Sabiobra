import { pageCaptureSchema, type PageCapture } from '@sabiobra/contracts';
import { readSelectionOrPage, type ReadScope } from '@/utils/read-scope';

export interface PageTarget {
  tabId: number;
  windowId: number;
}

export class PageReadError extends Error {}

export interface ActivePage {
  target: PageTarget;
  /** The whole page, or only the text the user selected on it. */
  scope: ReadScope;
  capture: PageCapture;
}

/** Captures the active tab, or its selection. Access comes from activeTab (the icon or its shortcut) or a site the user allowed (ADR 0005). */
export async function readActivePage(scope: ReadScope = 'page'): Promise<ActivePage> {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) throw new PageReadError('No active tab to read.');
  const target = { tabId: tab.id, windowId: tab.windowId };

  let result: unknown;
  try {
    const [injection] = await browser.scripting.executeScript({
      target: { tabId: tab.id },
      files: [scope === 'page' ? '/page-content.js' : '/selection-content.js'],
    });
    result = injection?.result;
  } catch (cause) {
    // Chrome's message may contain the page URL, so the UI shows a fixed text (PROJECT.md §13);
    // the original error is kept as the cause for the local DevTools console.
    throw new PageReadError(
      'Cannot read this page. Click the Sabiobra toolbar icon or press its shortcut while on the page, then try again. Chrome pages and the Web Store cannot be read.',
      { cause },
    );
  }

  const parsed = pageCaptureSchema.safeParse(result);
  if (!parsed.success) throw new PageReadError('The page returned unexpected data.');
  return { target, scope, capture: parsed.data };
}

/** What a skill runs on: the selection when there is one, else the whole page. */
export const readForSkill = (): Promise<ActivePage> => readSelectionOrPage(readActivePage);
