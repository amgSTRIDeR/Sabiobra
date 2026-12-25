import { describe, expect, it } from 'vitest';
import { ALL_SITES, allSitesAllowed, grantedSites, sitePattern } from './site-access';

describe('sitePattern', () => {
  it.each([
    ['https://www.linkedin.com/jobs/view/123?ref=x#top', 'https://www.linkedin.com/*'],
    ['https://job-boards.greenhouse.io/acme/jobs/1', 'https://job-boards.greenhouse.io/*'],
    ['https://example.com:8443/jobs', 'https://example.com:8443/*'],
  ])('is the exact origin of %s', (url, pattern) => {
    expect(sitePattern(url)).toBe(pattern);
  });

  it.each([
    ['plain http', 'http://example.com/jobs'],
    ['a Chrome page', 'chrome://extensions/'],
    ['the Web Store', 'https://chromewebstore.google.com/detail/x'],
    ['a local file', 'file:///home/me/job.html'],
    ['no URL', undefined],
    ['not a URL', 'jobs'],
  ])('is null for %s, which cannot be granted', (_case, url) => {
    expect(sitePattern(url)).toBeNull();
  });
});

describe('grantedSites', () => {
  it('lists the job sites the user allowed, without the model API and any wider pattern', () => {
    const origins = [
      'https://api.anthropic.com/*',
      'https://www.linkedin.com/*',
      'https://*/*',
      'https://boards.greenhouse.io/*',
    ];

    expect(grantedSites(origins, ['https://api.anthropic.com/*'])).toEqual([
      { pattern: 'https://boards.greenhouse.io/*', host: 'boards.greenhouse.io' },
      { pattern: 'https://www.linkedin.com/*', host: 'www.linkedin.com' },
    ]);
  });
});

describe('allSitesAllowed', () => {
  it('tells when every https site is allowed at once, not by a list of sites', () => {
    expect(allSitesAllowed([ALL_SITES, 'https://jobs.example.com/*'])).toBe(true);
    expect(allSitesAllowed(['https://jobs.example.com/*', 'https://api.anthropic.com/*'])).toBe(false);
  });

  it('keeps the grant of all sites out of the list of allowed sites', () => {
    expect(grantedSites([ALL_SITES, 'https://jobs.example.com/*'], [])).toEqual([
      { pattern: 'https://jobs.example.com/*', host: 'jobs.example.com' },
    ]);
  });
});
