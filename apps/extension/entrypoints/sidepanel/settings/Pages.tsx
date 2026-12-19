import type { ReactNode } from 'react';
import { ThemeChoices } from '@/components/brand';
import type { ThemeChoice } from '@/utils/theme-setting';
import { useUserContext } from '@/hooks/use-user-context';
import type { PanelView } from '@/utils/panel-view';
import { AboutMeEditor } from './AboutMeEditor';
import { FormCardEditor } from './FormCardEditor';
import { FormInstructionEditor } from './FormInstructionEditor';
import { LibraryPage } from './LibraryPage';
import { ModelSettings } from './ModelSettings';
import { SitesSettings } from './SitesSettings';
import { type SkillFocus, SkillsPage } from './SkillsPage';
import { useDocumentLibrary } from './use-document-library';
import { useSkills } from './use-skills';
import './settings.css';

/**
 * The Profile, Skills, Library and Settings tabs (Theme, Model and Allowed sites), inside the side
 * panel (ADR 0008). One shown at a time; the run is the panel's own.
 */
export function Pages(props: {
  /** The page shown; none while the run is. */
  view: PanelView;
  /** A skill to open and scroll to on the Skills tab, from its pencil in the run. */
  skillFocus: SkillFocus | null;
  theme: ThemeChoice;
}) {
  const { view, skillFocus, theme } = props;
  // One library for both tabs: a file deleted in the library shows at once in the skills that use it.
  const library = useDocumentLibrary();
  const skills = useSkills();
  const userContext = useUserContext();

  return (
    <div className="settings">
      {/* Every page stays mounted, hidden when not shown, so that a switch never drops unsaved edits. */}
      <Page id="profile" view={view}>
        <AboutMeEditor state={userContext.state} onSave={userContext.save} library={library.state} />
        <FormCardEditor />
        <FormInstructionEditor />
      </Page>
      <Page id="skills" view={view}>
        <SkillsPage
          state={skills.state}
          save={skills.save}
          library={library.state}
          saveLibrary={library.save}
          focus={skillFocus}
        />
      </Page>
      <Page id="library" view={view}>
        <LibraryPage state={library.state} save={library.save} />
      </Page>
      <Page id="settings" view={view}>
        <ThemeChoices choice={theme} />
        <ModelSettings />
        <SitesSettings />
      </Page>
    </div>
  );
}

function Page(props: { id: Exclude<PanelView, 'run'>; view: PanelView; children: ReactNode }) {
  const { id, view, children } = props;
  return (
    <div className="page" id={`page-${id}`} role="tabpanel" aria-labelledby={`app-tab-${id}`} hidden={view !== id}>
      {children}
    </div>
  );
}
