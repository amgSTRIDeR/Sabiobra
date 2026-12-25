/** Chrome never lets extensions script these pages, so access to them is not offered. */
const PROTECTED_HOSTS = new Set(['chromewebstore.google.com', 'chrome.google.com']);

/**
 * The exact origin to ask for so that the side panel can read this site without a click on the
 * icon (ADR 0005): https only, as `optional_host_permissions` allows nothing else.
 */
export function sitePattern(url: string | undefined): string | null {
  if (url === undefined || !URL.canParse(url)) return null;
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || PROTECTED_HOSTS.has(parsed.hostname)) return null;
  return `${parsed.origin}/*`;
}

/** The sites the user allowed: exact origins only, `exclude` (such as the model API) left out. */
export function grantedSites(origins: readonly string[], exclude: readonly string[]): { pattern: string; host: string }[] {
  return origins
    .filter(
      (pattern) =>
        !exclude.includes(pattern) && !pattern.slice(0, -2).includes('*') && sitePattern(pattern.slice(0, -1)) === pattern,
    )
    .map((pattern) => ({ pattern, host: new URL(pattern.slice(0, -1)).host }))
    .sort((a, b) => a.host.localeCompare(b.host));
}

/**
 * Every https site at once, as `optional_host_permissions` declares it: the user may allow it instead
 * of site by site (asked 2026-12-25). Chrome cannot take one site out of it.
 */
export const ALL_SITES = 'https://*/*';

export const allSitesAllowed = (origins: readonly string[]): boolean => origins.includes(ALL_SITES);
