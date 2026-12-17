import { useEffect, useState } from 'react';
import { Logo, ThemeSwitch, useTheme } from '@/components/brand';
import { useUserContext } from '@/hooks/use-user-context';
import { SETTINGS_TABS, tabFromHash } from '@/utils/settings-tab';
import { AboutMeEditor } from './AboutMeEditor';
import { FormCardEditor } from './FormCardEditor';
import { LibraryPage } from './LibraryPage';
import { ModelSettings } from './ModelSettings';
import { SitesSettings } from './SitesSettings';
import { SkillsPage } from './SkillsPage';
import { useDocumentLibrary } from './use-document-library';
import { useSkills } from './use-skills';

/** Every setting lives here, one tab at a time; the side panel only works with the open page (PROJECT.md §13). */
export function OptionsApp() {
  // One library for both pages: a file deleted in the library shows at once in the skills that use it.
  const library = useDocumentLibrary();
  const skills = useSkills();
  const userContext = useUserContext();
  const theme = useTheme();
  const [tab, setTab] = useState(() => tabFromHash(location.hash));

  // The tab lives in the address, so that a reload and the browser's Back keep it.
  useEffect(() => {
    const follow = () => setTab(tabFromHash(location.hash));
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, []);

  return (
    <>
      <header className="top">
        <div className="top-in">
          <div className="top-row">
            <h1 className="brand">
              <Logo />
              sabiobra <span className="brand-page">settings</span>
            </h1>
            <ThemeSwitch theme={theme} />
          </div>
          <nav className="tabs" aria-label="Settings sections">
            {SETTINGS_TABS.map(({ id, label }) => (
              <a key={id} href={`#${id}`} className="tab" aria-current={tab === id ? 'page' : undefined}>
                {label}
              </a>
            ))}
          </nav>
        </div>
      </header>
      {/* Every tab stays mounted, hidden when not shown, so that a switch never drops unsaved edits. */}
      <main>
        <div hidden={tab !== 'model'}>
          <ModelSettings />
        </div>
        <div hidden={tab !== 'profile'}>
          <AboutMeEditor state={userContext.state} onSave={userContext.save} />
          <FormCardEditor />
        </div>
        <div hidden={tab !== 'skills'}>
          <SkillsPage state={skills.state} save={skills.save} library={library.state} />
        </div>
        <div hidden={tab !== 'library'}>
          <LibraryPage state={library.state} save={library.save} />
        </div>
        <div hidden={tab !== 'sites'}>
          <SitesSettings />
        </div>
      </main>
    </>
  );
}
