import { useEffect, useRef, useState } from 'react';
import { EMPTY_USER_CONTEXT, userContextSchema, type UserContext } from '@sabiobra/contracts';
import { useAutosave } from '@/hooks/use-autosave';
import type { UserContextState } from '@/hooks/use-user-context';
import { repeats, factsFromText } from '@/utils/fact-list';
import { BackgroundTools } from './BackgroundTools';
import type { DocumentLibraryState } from './use-document-library';
import { FactList } from './FactList';
import { SaveStatus } from './SaveStatus';
import type { SetupStep } from './setup-step';

const MAX_ABOUT_ME = 4_000;
/**
 * Profile → Background: what analysis sends to the model with the job. Criteria are the skills' own
 * since ADR 0011; the profile keeps what it stores (none once they moved).
 */
export function AboutMeEditor(props: {
  state: UserContextState;
  onSave: (context: UserContext) => Promise<void>;
  /** The files the model may read facts from. */
  library: DocumentLibraryState;
  /** Shown as a step of the setup wizard. */
  setup?: SetupStep;
}) {
  const { state, onSave, library, setup } = props;
  const saved = state.status === 'loaded' ? state.context : EMPTY_USER_CONTEXT;

  const [aboutMe, setAboutMe] = useState(saved.aboutMe);
  /** The text last sent to storage: reading it back must not overwrite what was typed since. */
  const sent = useRef<string | null>(null);

  // Show the stored values once they have loaded, or when another place changed them.
  useEffect(() => {
    if (state.status !== 'loaded' || state.context.aboutMe === sent.current) return;
    setAboutMe(state.context.aboutMe);
  }, [state]);

  const draft: UserContext = {
    version: 2,
    aboutMe,
    criteria: saved.criteria,
  };
  // Saved as the user types (plan N3); unreadable stored details are replaced only by an edit.
  const autosave = useAutosave({
    value: draft,
    ready: state.status !== 'loading',
    save: async (value) => {
      sent.current = value.aboutMe;
      await onSave(userContextSchema.parse(value));
    },
    check: (value) => (userContextSchema.safeParse(value).success ? null : 'Too long to save: shorten it.'),
  });

  if (state.status === 'loading') return <p role="status">Loading your background…</p>;

  const repeatCount = repeats(factsFromText(aboutMe)).filter((earlier) => earlier !== null).length;

  const body = (
    <>
      {state.status === 'unreadable' && (
        <p role="alert">Your saved details could not be read and were left unchanged. Your first edit here replaces them.</p>
      )}

      <BackgroundTools value={aboutMe} maxLength={MAX_ABOUT_ME} onChange={setAboutMe} library={library} />
      <div className="field">
        <small>Enter starts the next fact.</small>
        <FactList
          value={aboutMe}
          onChange={setAboutMe}
          maxLength={MAX_ABOUT_ME}
          placeholder="5 years of TypeScript and Node.js"
        />
        <small className="counter">
          {aboutMe.length}/{MAX_ABOUT_ME}
          {repeatCount > 0 && ` · ${repeatCount} ${repeatCount === 1 ? 'repeat' : 'repeats'}`}
        </small>
      </div>

      <SaveStatus state={autosave.state} onUndo={() => void autosave.undo().then((value) => setAboutMe(value.aboutMe))} />
      {setup && (
        <p>
          <button type="button" className="primary" onClick={() => void autosave.flush().then(setup.onContinue)}>
            {setup.continueLabel}
          </button>{' '}
          {setup.actions}
        </p>
      )}
    </>
  );
  // In the wizard, the step gives the heading and why.
  if (setup) return <div ref={autosave.area}>{body}</div>;
  return (
    <section aria-labelledby="background-heading" ref={autosave.area}>
      <h2 id="background-heading">Background</h2>
      <p className="lead">
        What your skills should know, a fact per row: for jobs, your skills, experience, where you live and can work. Sent to the
        model with the page when a skill runs; stored only in this browser.
      </p>
      {body}
    </section>
  );
}
