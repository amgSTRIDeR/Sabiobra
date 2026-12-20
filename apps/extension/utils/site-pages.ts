/**
 * A site's pages read by code (ADR 0011): the page fetched without cookies, its own text by lines,
 * and the pages of the same site it links to, for the user to tick. Nothing runs from the page:
 * it is parsed as inert HTML, and its text is data for the model, never instructions.
 */
export class SiteReadError extends Error {}

/** The pages read from one site at most, the first one included. */
export const MAX_SITE_PAGES = 10;
/** The sections listed from a page at most. */
const MAX_SECTIONS = 30;
/** Far above a page of text; a larger answer is not read. */
const MAX_PAGE_CHARS = 2_000_000;

/**
 * The https address in "site.example", "https://site.example/about?ref=x"; without query and
 * fragment. Null for anything else, a local address included: only public https sites are asked for.
 */
export function siteAddress(input: string): URL | null {
  const trimmed = input.trim();
  if (trimmed === '') return null;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }
  const host = url.hostname;
  if (url.protocol !== 'https:' || !host.includes('.') || /^[\d.]+$/.test(host) || host.startsWith('[')) return null;
  url.search = '';
  url.hash = '';
  return url;
}

export interface SitePage {
  title: string;
  /** The page's own text, a line per heading, paragraph or list item; empty for a page drawn by a script. */
  text: string;
  /** Pages of the same site the page links to, in order, once each. */
  sections: { url: string; label: string }[];
}

/** Elements that are not the page's own text: code, menus, the frame around the content. */
const SKIPPED = 'script, style, noscript, template, svg, canvas, iframe, object, nav, header, footer, form, button, select';
/** Elements whose whole text is one line, with its mark for the model. */
const LINE_PREFIX: Record<string, string> = {
  H1: '# ',
  H2: '# ',
  H3: '# ',
  H4: '# ',
  H5: '# ',
  H6: '# ',
  LI: '- ',
  P: '',
  DT: '',
  DD: '',
  TD: '',
  TH: '',
  BLOCKQUOTE: '',
  FIGCAPTION: '',
  PRE: '',
  CAPTION: '',
};
const INLINE = new Set(
  'A ABBR B BDI BDO CITE CODE DATA DFN EM I KBD LABEL MARK Q S SAMP SMALL SPAN STRONG SUB SUP TIME U VAR WBR BR'.split(' '),
);
/** Links to files are not sections. */
const FILE = /\.(pdf|jpe?g|png|gif|webp|svg|zip|mp[34]|mov|docx?|xlsx?|pptx?)$/i;

const clean = (text: string) => text.replace(/\s+/g, ' ').trim();

function textLines(root: Element): string[] {
  const lines: string[] = [];
  const walk = (element: Element) => {
    let inline = '';
    const flush = () => {
      if (clean(inline) !== '') lines.push(clean(inline));
      inline = '';
    };
    for (const node of Array.from(element.childNodes)) {
      if (node.nodeType === 3) inline += node.textContent ?? '';
      if (node.nodeType !== 1) continue;
      const child = node as Element;
      const prefix = LINE_PREFIX[child.tagName];
      if (INLINE.has(child.tagName)) {
        inline += ` ${child.textContent ?? ''} `;
      } else if (prefix !== undefined) {
        flush();
        const text = clean(child.textContent ?? '');
        if (text !== '') lines.push(prefix + text);
      } else {
        flush();
        walk(child);
      }
    }
    flush();
  };
  walk(root);
  return lines;
}

function sectionLinks(document: Document, page: URL): SitePage['sections'] {
  const here = `${page.origin}${page.pathname.replace(/\/+$/, '')}`;
  const seen = new Set<string>([here]);
  const sections: SitePage['sections'] = [];
  for (const anchor of Array.from(document.querySelectorAll('a[href]'))) {
    let url: URL;
    try {
      url = new URL(anchor.getAttribute('href') ?? '', page);
    } catch {
      continue;
    }
    if (url.origin !== page.origin || url.protocol !== 'https:' || FILE.test(url.pathname)) continue;
    url.hash = '';
    const key = `${url.origin}${url.pathname.replace(/\/+$/, '')}${url.search}`;
    if (seen.has(key)) continue;
    seen.add(key);
    sections.push({ url: url.href, label: clean(anchor.textContent ?? '').slice(0, 80) || url.pathname });
    if (sections.length >= MAX_SECTIONS) break;
  }
  return sections;
}

/** Reads a fetched page; `url` is where it came from, after redirects. */
export function parseSitePage(html: string, url: URL): SitePage {
  const document = new DOMParser().parseFromString(html, 'text/html');
  // Sections first: a site's menu is where its sections are, and the menu is not its text.
  const sections = sectionLinks(document, url);
  for (const element of Array.from(document.querySelectorAll(SKIPPED))) element.remove();
  return { title: clean(document.title), text: document.body ? textLines(document.body).join('\n') : '', sections };
}

/** Fetches a page of a site the user gave access to, without cookies: what anyone can see. */
export async function readSitePage(url: URL, fetch: typeof globalThis.fetch, signal: AbortSignal): Promise<SitePage> {
  let response: Response;
  try {
    response = await fetch(url.href, { credentials: 'omit', redirect: 'follow', signal });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new SiteReadError(`${url.host} could not be reached. Open the page and use "From this page".`, { cause: error });
  }
  if (!response.ok) throw new SiteReadError(`The site answered with an error (${response.status}).`);
  const type = response.headers.get('content-type') ?? '';
  if (!/text\/html|application\/xhtml\+xml/i.test(type)) throw new SiteReadError(`${url.href} is not a web page.`);
  const length = Number(response.headers.get('content-length'));
  if (length > MAX_PAGE_CHARS) throw new SiteReadError('The page is too large to read.');
  const html = await response.text();
  if (html.length > MAX_PAGE_CHARS) throw new SiteReadError('The page is too large to read.');
  return parseSitePage(html, response.url ? new URL(response.url) : url);
}
