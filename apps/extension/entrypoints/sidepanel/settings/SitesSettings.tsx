import { useEffect, useState } from 'react';
import { ANTHROPIC_ORIGIN } from '@sabiobra/llm';
import { originPattern } from '@/utils/provider-setting';
import { grantedSites } from '@/utils/site-access';

type Site = ReturnType<typeof grantedSites>[number];

/** Settings → Allowed sites: job sites the side panel reads without a click on the icon (ADR 0005). */
export function SitesSettings() {
  const [sites, setSites] = useState<Site[] | null>(null);

  useEffect(() => {
    let disposed = false;
    const refresh = () =>
      void browser.permissions.getAll().then(({ origins = [] }) => {
        // The model API has its own place under Model.
        if (!disposed) setSites(grantedSites(origins, [originPattern(ANTHROPIC_ORIGIN)]));
      });
    refresh();
    browser.permissions.onAdded.addListener(refresh);
    browser.permissions.onRemoved.addListener(refresh);
    return () => {
      disposed = true;
      browser.permissions.onAdded.removeListener(refresh);
      browser.permissions.onRemoved.removeListener(refresh);
    };
  }, []);

  return (
    <section aria-labelledby="sites-heading">
      <h2 id="sites-heading">Allowed sites</h2>
      <p>
        Sites you allowed from the side panel. Sabiobra reads them when the side panel is open on them, without a click on the
        icon; the text stays in this browser until you run a skill. On other sites, click the icon each time.
      </p>
      {sites === null && <p role="status">Loading…</p>}
      {sites?.length === 0 && <p>No sites allowed.</p>}
      {sites !== null && sites.length > 0 && (
        <ul>
          {sites.map(({ pattern, host }) => (
            <li key={pattern}>
              {host}{' '}
              <button type="button" onClick={() => void browser.permissions.remove({ origins: [pattern] })}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
