import { EMPTY_DOCUMENT_LIBRARY, EMPTY_FORM_CARD } from '@sabiobra/contracts';
import { useStored } from '@/hooks/use-stored';
import { LIBRARY_KEY, loadDocumentLibrary } from '@/utils/document-library';
import { CARD_KEY, loadFormCard } from '@/utils/form-card';
import type { PanelView } from '@/utils/panel-view';
import { SETUP_HIDDEN, SETUP_KEY, type SetupStepId, setupSteps } from '@/utils/profile-presets';
import { loadSkills, SKILLS_KEY } from '@/utils/skills';
import { CONTEXT_KEY, loadUserContext } from '@/utils/user-context';

const KEYS = [SETUP_KEY, CONTEXT_KEY, CARD_KEY, LIBRARY_KEY, SKILLS_KEY];

/** What the steps need to know, read again whenever the profile changes. */
async function load() {
  const storage = browser.storage.local;
  const [stored, context, card, library, skills] = await Promise.all([
    storage.get(SETUP_KEY),
    loadUserContext(storage),
    loadFormCard(storage),
    loadDocumentLibrary(storage),
    loadSkills(storage),
  ]);
  const setup = stored[SETUP_KEY] as { hidden?: unknown } | undefined;
  return {
    shown: setup?.hidden === false,
    steps: setupSteps({
      aboutMe: context.status === 'loaded' ? context.context.aboutMe : '',
      card: card.status === 'loaded' ? card.card : EMPTY_FORM_CARD,
      library: library.status === 'loaded' ? library.library : EMPTY_DOCUMENT_LIBRARY,
      skills: skills.status === 'loaded' ? skills.skills.skills.length : 0,
    }),
  };
}

const STEPS: Record<SetupStepId, { title: string; hint: string; target: { section: string } | { view: PanelView } }> = {
  background: {
    title: 'Background',
    hint: 'Facts about you for this profile: paste a text, read a PDF, a link or the open page.',
    target: { section: 'background-heading' },
  },
  links: {
    title: 'Links',
    hint: 'Your GitHub, LinkedIn, site: kept in Autofill data, also offered when you read a link.',
    target: { section: 'form-card-heading' },
  },
  form: {
    title: 'Autofill data, optional',
    hint: 'Name, email, phone and the like for forms.',
    target: { section: 'form-card-heading' },
  },
  library: {
    title: 'Documents, optional',
    hint: 'A CV, a portfolio text or a letter for skills to start from.',
    target: { view: 'library' },
  },
  skills: { title: 'Skills', hint: 'What to run on a page; edit or add them on Run.', target: { view: 'run' } },
};

/**
 * Profile → the setup steps of a new profile (ADR 0011): each opens its place and is done by what
 * the profile holds; any can wait. Hidden for good by the user, and never shown for older profiles.
 */
export function SetupGuide(props: { onOpen: (view: PanelView) => void }) {
  const { onOpen } = props;
  const state = useStored(KEYS, load);
  if (state === undefined || !state.shown) return null;
  const done = state.steps.filter((step) => step.done).length;

  return (
    <section aria-labelledby="setup-heading" className="setup-guide">
      <h2 id="setup-heading">Set up this profile</h2>
      <p className="lead">
        {done} of {state.steps.length} done. Each step can wait: everything stays here on the Profile tab.
      </p>
      <ol className="setup-steps">
        {state.steps.map((step) => {
          const { title, hint, target } = STEPS[step.id];
          return (
            <li key={step.id} className={step.done ? 'setup-step done' : 'setup-step'}>
              <span aria-hidden="true" className="setup-mark">
                {step.done ? '✓' : '○'}
              </span>
              <span className="setup-text">
                <strong>{title}</strong>
                {step.done && <span className="visually-hidden"> (done)</span>}
                <small className="setup-hint">{hint}</small>
              </span>
              <button
                type="button"
                className="quiet"
                onClick={() => {
                  if ('view' in target) onOpen(target.view);
                  else document.getElementById(target.section)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
                }}
              >
                Open
              </button>
            </li>
          );
        })}
      </ol>
      <button type="button" onClick={() => void browser.storage.local.set({ [SETUP_KEY]: SETUP_HIDDEN })}>
        Hide these steps
      </button>
    </section>
  );
}
