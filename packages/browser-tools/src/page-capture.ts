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
  /** The block's own text nodes, to tell whether the user's selection covers its text. */
  nodes: Text[];
}

export function capturePage(document: Document, limits: CaptureLimits): PageCapture {
  const view = document.defaultView;
  if (!view) throw new Error('capturePage needs a document attached to a window');

  const rawBlocks: RawBlock[] = [];
  // The block each element is still adding text to. A nested block ends it, so text before and
  // after a nested block forms separate blocks in document order, such as inline section
  // headings between lists in one container.
  const openBlocks = new Map<Element, RawBlock>();

  const append = (blockElement: Element, text: string, node?: Text): void => {
    const existing = openBlocks.get(blockElement);
    if (existing) {
      existing.parts.push(text);
      if (node) existing.nodes.push(node);
    } else if (text.trim() !== '') {
      // A block takes its position from its first non-whitespace text.
      const raw = { kind: kindOf(blockElement), parts: [text], nodes: node ? [node] : [] };
      openBlocks.set(blockElement, raw);
      rawBlocks.push(raw);
    }
  };

  const walk = (element: Element, blockElement: Element): void => {
    for (const child of element.childNodes) {
      if (child.nodeType === child.TEXT_NODE) {
        append(blockElement, child.nodeValue ?? '', child as Text);
      } else if (child.nodeType === child.ELEMENT_NODE) {
        const childElement = child as Element;
        const tag = childElement.localName;
        if (tag === 'br') {
          append(blockElement, ' ');
        } else if (!SKIPPED_TAGS.has(tag) && !isHidden(childElement, view)) {
          const isBlock = BLOCK_TAGS.has(tag);
          if (isBlock) openBlocks.delete(blockElement);
          walk(childElement, isBlock ? childElement : blockElement);
          if (isBlock) openBlocks.delete(blockElement);
        }
      }
    }
  };

  if (document.body) walk(document.body, document.body);

  const ranges = selectionRanges(document);
  const blocks: TextBlock[] = [];
  const selectedBlockIds: string[] = [];
  let totalChars = 0;
  let truncated = false;

  for (const raw of rawBlocks) {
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
    const id = `b${blocks.length + 1}`;
    blocks.push({ id, kind: raw.kind, text });
    if (raw.nodes.some((node) => isSelected(node, ranges))) selectedBlockIds.push(id);
  }

  return {
    url: document.URL,
    title: document.title,
    language: document.documentElement.lang.trim() || null,
    blocks,
    truncated,
    selectedBlockIds,
  };
}

/** Narrows a capture to the blocks the user selected, keeping their ids so citations still match. */
export function selectionOnly(capture: PageCapture): PageCapture {
  const selected = new Set(capture.selectedBlockIds);
  return { ...capture, blocks: capture.blocks.filter((block) => selected.has(block.id)) };
}

function selectionRanges(document: Document): Range[] {
  const selection = document.getSelection();
  if (!selection || selection.isCollapsed) return [];
  return Array.from({ length: selection.rangeCount }, (_, index) => selection.getRangeAt(index));
}

function isSelected(node: Text, ranges: Range[]): boolean {
  if (node.data.trim() === '') return false;
  return ranges.some((range) => {
    if (!range.intersectsNode(node)) return false;
    // A range that merely touches the node, as after a triple click on the previous block.
    if (node === range.endContainer && range.endOffset === 0) return false;
    if (node === range.startContainer && range.startOffset >= node.length) return false;
    return true;
  });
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
