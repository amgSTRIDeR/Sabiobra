import type { PageCapture, TextBlock, TextBlockKind } from '@sabiobra/contracts';

export interface CaptureLimits {
  maxBlocks: number;
  maxBlockChars: number;
  maxTotalChars: number;
}

// About 10k tokens: a long posting whose requirements follow pages of company story and benefits
// still reaches the model whole (`platform-engineer-long`); 12,000 characters, set for small local
// models, cut such postings before their requirements.
export const DEFAULT_CAPTURE_LIMITS: CaptureLimits = { maxBlocks: 300, maxBlockChars: 2_000, maxTotalChars: 40_000 };

// Not page content, or holds form values that must never reach the model (PROJECT.md §7.2).
const SKIPPED_TAGS = new Set([
  'script',
  'style',
  'noscript',
  'template',
  'textarea',
  'select',
  'input',
  'svg',
  'canvas',
  'iframe',
  'object',
]);

const BLOCK_TAGS = new Set([
  'address',
  'article',
  'aside',
  'blockquote',
  'body',
  'caption',
  'dd',
  'details',
  'div',
  'dl',
  'dt',
  'fieldset',
  'figcaption',
  'figure',
  'footer',
  'form',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'header',
  'legend',
  'li',
  'main',
  'nav',
  'ol',
  'p',
  'pre',
  'section',
  'summary',
  'table',
  'tbody',
  'td',
  'tfoot',
  'th',
  'thead',
  'tr',
  'ul',
]);

const HEADING_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);

interface RawBlock {
  kind: TextBlockKind;
  parts: string[];
  /** The block's own text nodes, to tell whether the user's selection covers its text. */
  nodes: Text[];
}

/**
 * Visible text of the page, or with scope "selection" only the blocks the user selected: the limits
 * then apply to the selection, so a long page before it cannot push it out, and page chrome is not
 * left out, since the user chose the text. Hidden and form text stay out either way.
 */
export function capturePage(document: Document, limits: CaptureLimits, scope: 'page' | 'selection' = 'page'): PageCapture {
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

  const noise = noiseContext(document);
  const walk = (element: Element, blockElement: Element, inPosting: boolean): void => {
    for (const child of element.childNodes) {
      if (child.nodeType === child.TEXT_NODE) {
        append(blockElement, child.nodeValue ?? '', child as Text);
      } else if (child.nodeType === child.ELEMENT_NODE) {
        const childElement = child as Element;
        const tag = childElement.localName;
        if (tag === 'br') {
          append(blockElement, ' ');
        } else if (
          !SKIPPED_TAGS.has(tag) &&
          !isHidden(childElement, view) &&
          (scope === 'selection' || !isNoise(childElement, inPosting, noise))
        ) {
          const isBlock = BLOCK_TAGS.has(tag);
          if (isBlock) openBlocks.delete(blockElement);
          walk(childElement, isBlock ? childElement : blockElement, inPosting || isPosting(childElement));
          if (isBlock) openBlocks.delete(blockElement);
        }
      }
    }
  };

  if (document.body) walk(document.body, document.body, false);

  const ranges = selectionRanges(document);
  const blocks: TextBlock[] = [];
  const selectedBlockIds: string[] = [];
  let totalChars = 0;
  let truncated = false;

  for (const raw of rawBlocks) {
    let text = normalizeWhitespace(raw.parts.join(''));
    if (text === '') continue;
    const selected = raw.nodes.some((node) => isSelected(node, ranges));
    if (scope === 'selection' && !selected) continue;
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
    if (selected) selectedBlockIds.push(id);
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

// Page chrome around a posting (docs/implementation-plan.md, C2 "Page text cleanup"). The rules are
// deliberately narrow: dropping a block that holds a requirement costs more than keeping noise.

/** Class and id tokens of cookie banners and ads; matched as whole tokens, so `address` or `header` stay. */
const NOISE_TOKENS = new Set([
  'cookie',
  'cookies',
  'consent',
  'gdpr',
  'onetrust',
  'ad',
  'ads',
  'advert',
  'adverts',
  'advertisement',
  'sponsored',
  'promoted',
]);

/** Whole accessible names of ad and consent regions. */
const NOISE_LABELS = new Set([
  'ad',
  'ads',
  'advertisement',
  'advertisements',
  'sponsored',
  'promoted',
  'cookie consent',
  'cookie banner',
]);

const SOCIAL_NETWORKS = [
  'linkedin.com',
  'x.com',
  'twitter.com',
  'facebook.com',
  'instagram.com',
  'youtube.com',
  'tiktok.com',
  'threads.net',
];

interface NoiseContext {
  /** Whether the page marks its main content; only then is a sidebar outside it complementary. */
  hasPosting: boolean;
  /** The social network the page itself is on, whose links are content there. */
  ownNetwork: string | null;
  baseUrl: string;
}

function noiseContext(document: Document): NoiseContext {
  const host = URL.canParse(document.URL) ? new URL(document.URL).hostname : '';
  return {
    hasPosting: document.querySelector('main, article, [role="main"], [role="article"]') !== null,
    ownNetwork: socialNetworkOf(host),
    baseUrl: document.baseURI,
  };
}

function isPosting(element: Element): boolean {
  const role = element.getAttribute('role');
  return element.localName === 'main' || element.localName === 'article' || role === 'main' || role === 'article';
}

function isNoise(element: Element, inPosting: boolean, context: NoiseContext): boolean {
  const tag = element.localName;
  const role = element.getAttribute('role');
  if (tag === 'nav' || role === 'navigation' || role === 'search') return true;
  if (!inPosting && (tag === 'footer' || role === 'contentinfo')) return true;
  if (!inPosting && context.hasPosting && !isPosting(element) && (tag === 'aside' || role === 'complementary')) {
    return true;
  }
  const tokens = `${element.getAttribute('class') ?? ''} ${element.id}`.toLowerCase().split(/[^a-z0-9]+/);
  if (tokens.some((token) => NOISE_TOKENS.has(token))) return true;
  const label = element.getAttribute('aria-label')?.trim().toLowerCase();
  if (label !== undefined && NOISE_LABELS.has(label)) return true;
  if (tag === 'a') {
    const href = element.getAttribute('href');
    if (href !== null && URL.canParse(href, context.baseUrl)) {
      const network = socialNetworkOf(new URL(href, context.baseUrl).hostname);
      if (network !== null && network !== context.ownNetwork) return true;
    }
  }
  return false;
}

function socialNetworkOf(host: string): string | null {
  return SOCIAL_NETWORKS.find((domain) => host === domain || host.endsWith(`.${domain}`)) ?? null;
}
