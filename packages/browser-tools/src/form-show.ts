import type { FormShowRequest, FormShowResult } from '@sabiobra/contracts';
import type { FormRegistry } from './form-fill';

const OUTLINE_MS = 1_800;

/**
 * Shows the user one field of the inspection (PROJECT.md §10.6): scrolls it to the middle of the view
 * and outlines it for a moment, then puts the page's own outline back. No focus, click or value
 * change, so the page's scripts see nothing. A hidden control, such as the input of a drop zone, is
 * shown through the nearest box around it that is displayed.
 */
export function showField(registry: FormRegistry | undefined, request: FormShowRequest): FormShowResult {
  if (!registry || registry.revision !== request.revision) return 'page_changed';
  const element = registry.places.get(request.fieldId);
  const view = element?.ownerDocument.defaultView;
  if (!element || !view || !element.isConnected) return 'page_changed';

  const target = displayed(element, view);
  target.scrollIntoView({ block: 'center', behavior: 'smooth' });
  const { outline, outlineOffset } = target.style;
  target.style.outline = '3px solid #c9f04a';
  target.style.outlineOffset = '3px';
  view.setTimeout(() => {
    target.style.outline = outline;
    target.style.outlineOffset = outlineOffset;
  }, OUTLINE_MS);
  return 'shown';
}

function displayed(element: HTMLElement, view: Window): HTMLElement {
  let node: HTMLElement = element;
  while (node.parentElement && node.localName !== 'body') {
    const style = view.getComputedStyle(node);
    if (!node.hidden && style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0') return node;
    node = node.parentElement;
  }
  return node;
}
