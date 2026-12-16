import { useEffect, useState } from 'react';

/**
 * A value read from `chrome.storage.local`, read again whenever one of its keys changes, so that a
 * change saved in Options shows in the side panel at once. `undefined` until the first read.
 */
export function useStored<T>(keys: readonly string[], load: () => Promise<T>): T | undefined {
  const [value, setValue] = useState<T>();
  // The keys and loader are fixed per call site; a joined string keeps the effect from re-running.
  const watched = keys.join('\n');

  // biome-ignore lint/correctness/useExhaustiveDependencies: `load` is a module-level reader per call site.
  useEffect(() => {
    let disposed = false;
    // Reads may finish out of order; only the latest one is shown.
    let latest = 0;
    const read = () => {
      const run = ++latest;
      void load().then((loaded) => {
        if (!disposed && run === latest) setValue(() => loaded);
      });
    };
    const names = new Set(watched.split('\n'));
    const onChanged = (changes: Record<string, unknown>, area: string) => {
      if (area === 'local' && Object.keys(changes).some((key) => names.has(key))) read();
    };
    read();
    browser.storage.onChanged.addListener(onChanged);
    return () => {
      disposed = true;
      browser.storage.onChanged.removeListener(onChanged);
    };
  }, [watched]);

  return value;
}
