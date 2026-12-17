import { Logo, ThemeSwitch, useTheme } from '@/components/brand';
import { useUserContext } from '@/hooks/use-user-context';
import { AboutMeEditor } from './AboutMeEditor';
import { FormCardEditor } from './FormCardEditor';
import { LibraryPage } from './LibraryPage';
import { ModelSettings } from './ModelSettings';
import { SitesSettings } from './SitesSettings';
import { SkillsPage } from './SkillsPage';
import { useDocumentLibrary } from './use-document-library';
import { useSkills } from './use-skills';

/** Every setting lives here; the side panel only works with the open page (PROJECT.md §13). */
export function OptionsApp() {
  // One library for both pages: a file deleted in the library shows at once in the skills that use it.
  const library = useDocumentLibrary();
  const skills = useSkills();
  const userContext = useUserContext();
  const theme = useTheme();
  return (
    <main>
      <header className="header">
        <h1 className="brand">
          <Logo />
          sabiobra <span className="brand-page">settings</span>
        </h1>
        <ThemeSwitch theme={theme} />
      </header>
      <ModelSettings />
      {/* A group, not a zone: its two parts are zones of their own, so the form card does not merge into the criteria. */}
      <section className="group" aria-labelledby="profile-heading">
        <h2 id="profile-heading">Profile</h2>
        <AboutMeEditor state={userContext.state} onSave={userContext.save} />
        <FormCardEditor />
      </section>
      <SkillsPage state={skills.state} save={skills.save} library={library.state} />
      <LibraryPage state={library.state} save={library.save} />
      <SitesSettings />
    </main>
  );
}
