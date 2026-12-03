import type { PageCapture, TextBlock, TextBlockKind } from '@sabiobra/contracts';

export interface CaptureLimits {
  maxBlocks: number;
  maxBlockChars: number;
  maxTotalChars: number;
}

// Conservative S0 bound (~3k tokens) so a capture fits a small model's context;
// budgets per model are tuned in S1 (PROJECT.md §7.2).
export const DEFAULT_CAPTURE_LIMITS: CaptureLimits = { maxBlocks: 300, maxBlockChars: 2_000, maxTotalChars: 12_000 };

// Not page content, or holds form values that must never reach the model (PROJECT.md §7.2).
const SKIPPED_TAGS = new Set([
  'script', 'style', 'noscript', 'template', 'textarea', 'select', 'input',
  'svg', 'canvas', 'iframe', 'object',
]);

const BLOCK_TAGS = new Set([
  'address', 'article', 'aside', 'blockquote', 'body', 'caption', 'dd', 'details', 'div', 'dl',
  'dt', 'fieldset', 'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'header', 'legend', 'li', 'main', 'nav', 'ol', 'p', 'pre', 'section', 'summary', 'table',
  'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'ul',
]);

const HEADING_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);

interface RawBlock {
  kind: TextBlockKind;
  parts: string[];
}

export function capturePage(document: Document, limits: CaptureLimits): PageCapture {
  const view = document.defaultView;
  if (!view) throw new Error('capturePage needs a document attached to a window');

  const rawBlocks = new Map<Element, RawBlock>();

  const append = (blockElement: Element, text: string): void => {
    const existing = rawBlocks.get(blockElement);
    if (existing) {
      existing.parts.push(text);
    } else if (text.trim() !== '') {
      // A block takes its position from its first non-whitespace text.
      rawBlocks.set(blockElement, { kind: kindOf(blockElement), parts: [text] });
    }
  };

  const walk = (element: Element, blockElement: Element): void => {
    for (const child of element.childNodes) {
      if (child.nodeType === child.TEXT_NODE) {
        append(blockElement, child.nodeValue ?? '');
      } else if (child.nodeType === child.ELEMENT_NODE) {
        const childElement = child as Element;
        const tag = childElement.localName;
        if (tag === 'br') {
          append(blockElement, ' ');
        } else if (!SKIPPED_TAGS.has(tag) && !isHidden(childElement, view)) {
          const isBlock = BLOCK_TAGS.has(tag);
          // A nested block separates the surrounding text of its parent block.
          if (isBlock) append(blockElement, ' ');
          walk(childElement, isBlock ? childElement : blockElement);
          if (isBlock) append(blockElement, ' ');
        }
      }
    }
  };

  if (document.body) walk(document.body, document.body);

  const blocks: TextBlock[] = [];
  let totalChars = 0;
  let truncated = false;

  for (const raw of rawBlocks.values()) {
    let text = normalizeWhitespace(raw.parts.join(''));
    if (text === '') continue;
    if (blocks.length === limits.maxBlocks) {
      truncated = true;
      break;
    }
    if (text.length > limits.maxBlockChars) {
      text = text.slice(0, limits.maxBlockChars);
      truncated = true;
    }
    if (totalChars + text.length > limits.maxTotalChars) {
      truncated = true;
      break;
    }
    totalChars += text.length;
    blocks.push({ id: `b${blocks.length + 1}`, kind: raw.kind, text });
  }

  return {
    url: document.URL,
    title: document.title,
    language: document.documentElement.lang.trim() || null,
    blocks,
    truncated,
  };
}

function kindOf(element: Element): TextBlockKind {
  if (HEADING_TAGS.has(element.localName)) return 'heading';
  if (element.localName === 'li') return 'list-item';
  return 'text';
}

function isHidden(element: Element, view: Window): boolean {
  if (element.hasAttribute('hidden') || element.getAttribute('aria-hidden') === 'true') return true;
  const style = view.getComputedStyle(element);
  return style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse';
}

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}
