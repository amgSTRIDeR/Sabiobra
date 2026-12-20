import { useEffect, useState } from 'react';
import { EMPTY_USER_CONTEXT, userContextSchema, type UserContext } from '@sabiobra/contracts';
import type { UserContextState } from '@/hooks/use-user-context';
import { repeats, factsFromText } from '@/utils/fact-list';
import { BackgroundTools } from './BackgroundTools';
import type { DocumentLibraryState } from './use-document-library';
import { FactList } from './FactList';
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
  const [message, setMessage] = useState<string | null>(null);

  // Show the stored values once they have loaded.
  useEffect(() => {
    if (state.status !== 'loaded') return;
    setAboutMe(state.context.aboutMe);
  }, [state]);

  if (state.status === 'loading') return <p role="status">Loading your background…</p>;

  const draft: UserContext = {
    version: 2,
    aboutMe,
    criteria: saved.criteria,
  };
  const repeatCount = repeats(factsFromText(aboutMe)).filter((earlier) => earlier !== null).length;
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved) || state.status === 'unreadable';
  const save = async () => {
    if (setup && !dirty) {
      setup.onSaved();
      return;
    }
    const parsed = userContextSchema.safeParse(draft);
    if (!parsed.success) {
      setMessage('Some fields are too long. Shorten them, then save again.');
      return;
    }
    await onSave(parsed.data);
    setMessage('Saved on this computer.');
    setup?.onSaved();
  };

  const body = (
    <>
      {state.status === 'unreadable' && (
        <p role="alert">
          Your saved details could not be read and were left unchanged. Saving replaces them with what you enter here.
        </p>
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

      <p>
        <button type="button" className="primary" onClick={() => void save()} disabled={!dirty && !setup}>
          {setup?.saveLabel ?? 'Save'}
        </button>{' '}
        {setup?.actions}
        {message && <span role="status">{message}</span>}
      </p>
    </>
  );
  // In the wizard, the step gives the heading and why.
  if (setup) return <div>{body}</div>;
  return (
    <section aria-labelledby="background-heading">
      <h2 id="background-heading">Background</h2>
      <p className="lead">
        What your skills should know, a fact per row: for jobs, your skills, experience, where you live and can work. Sent to the
        model with the page when a skill runs; stored only in this browser.
      </p>
      {body}
    </section>
  );
}
