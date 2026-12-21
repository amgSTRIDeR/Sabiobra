import { type FormCard, freeLabel, type PageCapture } from '@sabiobra/contracts';
import { loadFormCard, saveFormCard } from './form-card';
import type { SettingsStorage } from './model-setting';

type Links = FormCard['links'];

/** The form card holds at most this many links (`formCardSchema`). */
const MAX_LINKS = 10;

/** Known sites by name; any other by its host. */
const KNOWN_SITES: Record<string, string> = {
  'github.com': 'GitHub',
  'linkedin.com': 'LinkedIn',
  'behance.net': 'Behance',
  'dribbble.com': 'Dribbble',
  'artstation.com': 'ArtStation',
  'instagram.com': 'Instagram',
  'gitlab.com': 'GitLab',
};

const bareHost = (url: URL) => url.hostname.toLowerCase().replace(/^www\./, '');

/** A short label for a link in the form details: "GitHub", "LinkedIn", or the site's host. */
export function linkLabel(url: string): string {
  const host = bareHost(new URL(url));
  return (KNOWN_SITES[host] ?? host).slice(0, 50);
}

/** The same page however it is written: without "www.", a trailing slash, a query or a fragment. */
const sameKey = (url: string): string | null => {
  try {
    const parsed = new URL(url);
    return `${bareHost(parsed)}${parsed.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
};

export function hasLink(links: Links, url: string): boolean {
  const key = sameKey(url);
  return key !== null && links.some((link) => sameKey(link.url) === key);
}

/**
 * The profile's links with this one added, without its query or fragment, which may carry tracking.
 * The same list when the link is known, not https, or the list is full.
 */
export function addLink(links: Links, url: string): Links {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return links;
  }
  if (parsed.protocol !== 'https:' || links.length >= MAX_LINKS || hasLink(links, url)) return links;
  const clean = `${parsed.origin}${parsed.pathname}`;
  return [...links, { label: linkLabel(clean), url: clean }];
}

/** Adds a link to the saved form details (the profile's links, which Autofill inserts). */
export async function addStoredLink(storage: SettingsStorage, url: string): Promise<void> {
  const loaded = await loadFormCard(storage);
  if (loaded.status !== 'loaded') throw new Error('Your form details could not be read. They were left unchanged.');
  const links = addLink(loaded.card.links, url);
  const added = links.at(-1);
  if (links === loaded.card.links || added === undefined) return;
  const field = { label: freeLabel(loaded.fields, added.label), value: added.url, type: 'link' as const };
  await saveFormCard(storage, [...loaded.fields, field]);
}

const BLOCK_PREFIX = { heading: '# ', 'list-item': '- ', text: '' } as const;

/** A captured page as text for the model: its title and address, then a line per block. */
export function captureText(capture: PageCapture): string {
  const blocks = capture.blocks.map((block) => BLOCK_PREFIX[block.kind] + block.text);
  return `${capture.title}\n${capture.url}\n\n${blocks.join('\n')}`;
}
