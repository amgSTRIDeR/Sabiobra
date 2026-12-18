import type { ReactNode } from 'react';
import { useUserContext } from '@/hooks/use-user-context';
import { SETTINGS_TABS, type SettingsTab } from '@/utils/settings-tab';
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

/** Every setting, one tab at a time, inside the side panel (PROJECT.md §13). */
export function Settings(props: {
  tab: SettingsTab;
  onTab: (tab: SettingsTab) => void;
  /** A skill to open and scroll to on the Skills tab, from its pencil in the run. */
  skillFocus: SkillFocus | null;
}) {
  const { tab, onTab, skillFocus } = props;
  // One library for both tabs: a file deleted in the library shows at once in the skills that use it.
  const library = useDocumentLibrary();
  const skills = useSkills();
  const userContext = useUserContext();

  return (
    <div className="settings">
      <div className="tabs" role="tablist" aria-label="Settings">
        {SETTINGS_TABS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`settings-tab-${id}`}
            aria-selected={tab === id}
            aria-controls={`settings-panel-${id}`}
            className="tab"
            onClick={() => onTab(id)}
          >
            {label}
          </button>
        ))}
      </div>
      {/* Every tab stays mounted, hidden when not shown, so that a switch never drops unsaved edits. */}
      <Panel id="model" tab={tab}>
        <ModelSettings />
      </Panel>
      <Panel id="profile" tab={tab}>
        <AboutMeEditor state={userContext.state} onSave={userContext.save} />
        <FormCardEditor />
        <FormInstructionEditor />
      </Panel>
      <Panel id="skills" tab={tab}>
        <SkillsPage
          state={skills.state}
          save={skills.save}
          library={library.state}
          saveLibrary={library.save}
          focus={skillFocus}
        />
      </Panel>
      <Panel id="library" tab={tab}>
        <LibraryPage state={library.state} save={library.save} />
      </Panel>
      <Panel id="sites" tab={tab}>
        <SitesSettings />
      </Panel>
    </div>
  );
}

function Panel(props: { id: SettingsTab; tab: SettingsTab; children: ReactNode }) {
  const { id, tab, children } = props;
  return (
    <div role="tabpanel" id={`settings-panel-${id}`} aria-labelledby={`settings-tab-${id}`} hidden={tab !== id}>
      {children}
    </div>
  );
}
