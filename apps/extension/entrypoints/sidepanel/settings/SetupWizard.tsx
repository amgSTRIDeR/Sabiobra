import { useState } from 'react';
import { EMPTY_DOCUMENT_LIBRARY, EMPTY_FORM_CARD, type DocumentLibrary, type UserContext } from '@sabiobra/contracts';
import type { UserContextState } from '@/hooks/use-user-context';
import { useStored } from '@/hooks/use-stored';
import { LIBRARY_KEY, loadDocumentLibrary } from '@/utils/document-library';
import { CARD_KEY, loadFormCard } from '@/utils/form-card';
import type { PanelView } from '@/utils/panel-view';
import {
  nextStep,
  previousStep,
  readSetup,
  SETUP_HIDDEN,
  SETUP_KEY,
  SETUP_STEP_IDS,
  type SetupStepId,
  setupAt,
  setupSteps,
} from '@/utils/profile-presets';
import { loadSkills, SKILLS_KEY } from '@/utils/skills';
import { CONTEXT_KEY, loadUserContext } from '@/utils/user-context';
import { AboutMeEditor } from './AboutMeEditor';
import { FormCardEditor } from './FormCardEditor';
import { LibraryPage } from './LibraryPage';
import type { DocumentLibraryState } from './use-document-library';
import type { SkillsState } from './use-skills';

const KEYS = [SETUP_KEY, CONTEXT_KEY, CARD_KEY, LIBRARY_KEY, SKILLS_KEY];

/** The profile's setup and how far it got, read again whenever the profile changes. */
async function load() {
  const storage = browser.storage.local;
  const [stored, context, card, library, skills] = await Promise.all([
    storage.get(SETUP_KEY),
    loadUserContext(storage),
    loadFormCard(storage),
    loadDocumentLibrary(storage),
    loadSkills(storage),
  ]);
  return {
    setup: readSetup(stored[SETUP_KEY]),
    steps: setupSteps({
      aboutMe: context.status === 'loaded' ? context.context.aboutMe : '',
      card: card.status === 'loaded' ? card.card : EMPTY_FORM_CARD,
      library: library.status === 'loaded' ? library.library : EMPTY_DOCUMENT_LIBRARY,
      skills: skills.status === 'loaded' ? skills.skills.skills.length : 0,
    }),
  };
}

/** The setup of the active profile: `undefined` until read. */
export function useSetup() {
  return useStored(KEYS, load);
}

const storeSetup = (value: unknown) => browser.storage.local.set({ [SETUP_KEY]: value });

/** What each step fills in and why, shown above its editor. */
const STEPS: Record<SetupStepId, { title: string; optional: boolean; why: string }> = {
  background: {
    title: 'Background',
    optional: false,
    why: 'Facts about you that matter for this profile: what you do, your experience and works, where you are. Skills send them to the model with the page, so answers, fit checks and documents are about you. Paste a text, read a PDF, a link or the open page: the model splits it into facts, and you tick the ones to keep.',
  },
  links: {
    title: 'Links',
    optional: false,
    why: 'Your portfolio, site, GitHub or LinkedIn. Forms that ask for them get them from here, so you do not copy them each time.',
  },
  form: {
    title: 'Autofill data',
    optional: true,
    why: 'Name, email, phone and the like that forms ask again and again. Autofill types them in itself; they are never sent to the model. Leave empty what you prefer to type on each site.',
  },
  library: {
    title: 'Documents',
    optional: true,
    why: 'A CV, a portfolio or a letter. Skills start from them when they make a document, and read them as more facts about you. Files stay on this computer.',
  },
  skills: {
    title: 'Skills',
    optional: false,
    why: 'What this profile can do on a page. They run from the Run tab, where you can change them or add your own.',
  },
};

/**
 * Profile → the setup wizard of a new profile (ADR 0011): one step at a time, only what to fill in
 * and why. "Fill in later" leaves it for the usual Profile sections, with a line to come back.
 */
export function SetupWizard(props: {
  start: SetupStepId;
  profileName: string;
  userContext: { state: UserContextState; save: (context: UserContext) => Promise<void> };
  library: { state: DocumentLibraryState; save: (library: DocumentLibrary) => Promise<void> };
  skills: SkillsState;
  onOpen: (view: PanelView) => void;
}) {
  const { start, profileName, userContext, library, skills, onOpen } = props;
  const [step, setStep] = useState(start);
  const { title, optional, why } = STEPS[step];
  const next = nextStep(step);
  const previous = previousStep(step);

  const go = (to: SetupStepId) => {
    setStep(to);
    void storeSetup(setupAt('wizard', to));
    document.getElementById('setup-heading')?.scrollIntoView({ block: 'start' });
  };
  const finish = () => {
    void storeSetup(SETUP_HIDDEN);
    onOpen('run');
  };
  const forward = () => (next === null ? finish() : go(next));

  const back = previous !== null && (
    <button type="button" className="quiet" onClick={() => go(previous)}>
      Back
    </button>
  );
  // The editors' own Save moves on; Skip moves on without saving.
  const setup = {
    saveLabel: 'Save and continue',
    onSaved: forward,
    actions: (
      <>
        <button type="button" onClick={forward}>
          Skip
        </button>{' '}
        {back}
      </>
    ),
  };

  return (
    <section aria-labelledby="setup-heading" className="setup-wizard">
      <div className="setup-top">
        <span className="setup-count">
          Set up “{profileName}” · Step {SETUP_STEP_IDS.indexOf(step) + 1} of {SETUP_STEP_IDS.length}
        </span>
        <button type="button" className="quiet" onClick={() => void storeSetup(setupAt('paused', step))}>
          Fill in later
        </button>
      </div>
      <ol className="setup-progress" aria-hidden="true">
        {SETUP_STEP_IDS.map((id) => (
          <li key={id} className={SETUP_STEP_IDS.indexOf(id) <= SETUP_STEP_IDS.indexOf(step) ? 'reached' : undefined} />
        ))}
      </ol>
      <h2 id="setup-heading">
        {title}
        {optional && <small className="setup-optional"> · optional</small>}
      </h2>
      <p className="lead">{why}</p>

      {step === 'background' && (
        <AboutMeEditor state={userContext.state} onSave={userContext.save} library={library.state} setup={setup} />
      )}
      {step === 'links' && <FormCardEditor part="links" setup={setup} />}
      {step === 'form' && <FormCardEditor part="fields" setup={setup} />}
      {step === 'library' && (
        <>
          <LibraryPage state={library.state} save={library.save} inSetup />
          <p>
            <button type="button" className="primary" onClick={forward}>
              Continue
            </button>{' '}
            {back}
          </p>
        </>
      )}
      {step === 'skills' && (
        <>
          <SkillNames skills={skills} />
          <p>
            <button type="button" className="primary" onClick={finish}>
              Finish
            </button>{' '}
            {back}
          </p>
        </>
      )}
    </section>
  );
}

function SkillNames(props: { skills: SkillsState }) {
  const { skills } = props;
  if (skills.status === 'loading') return <p role="status">Loading the skills…</p>;
  if (skills.status !== 'loaded') return <p role="alert">Your saved skills could not be read. They were left unchanged.</p>;
  if (skills.skills.skills.length === 0) return <p>No skills yet: make one on Run with “+ New skill”.</p>;
  return (
    <ul className="setup-skills">
      {skills.skills.skills.map((skill) => (
        <li key={skill.id}>{skill.name}</li>
      ))}
    </ul>
  );
}

/** Profile, after "Fill in later": one line back into the wizard, or away for good. */
export function SetupPaused(props: { step: SetupStepId; left: number }) {
  const { step, left } = props;
  const resume = () => void storeSetup(setupAt('wizard', step));
  return (
    <p className="setup-paused">
      <span>
        Setup paused{left > 0 && `: ${left} ${left === 1 ? 'step' : 'steps'} left`}.{' '}
        <button type="button" className="link" onClick={resume}>
          Continue
        </button>
      </span>
      <button
        type="button"
        className="quiet icon"
        aria-label="Hide the setup for good"
        title="Hide for good"
        onClick={() => void storeSetup(SETUP_HIDDEN)}
      >
        ×
      </button>
    </p>
  );
}
