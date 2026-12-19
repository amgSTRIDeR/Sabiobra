import { useEffect, useState } from 'react';
import { CURRENT_JOB_KEY, type CurrentJob, loadCurrentJob } from '@/utils/current-job';

/** The job the user works on, read again whenever it changes; `undefined` until the first read. */
export function useCurrentJob(): CurrentJob | null | undefined {
  const [job, setJob] = useState<CurrentJob | null>();
  useEffect(() => {
    let disposed = false;
    let latest = 0;
    const read = () => {
      const run = ++latest;
      void loadCurrentJob(browser.storage.session).then((loaded) => {
        if (!disposed && run === latest) setJob(loaded);
      });
    };
    const onChanged = (changes: Record<string, unknown>, area: string) => {
      if (area === 'session' && CURRENT_JOB_KEY in changes) read();
    };
    read();
    browser.storage.onChanged.addListener(onChanged);
    return () => {
      disposed = true;
      browser.storage.onChanged.removeListener(onChanged);
    };
  }, []);
  return job;
}
