import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  CAPABILITIES,
  EMPTY_DOCUMENT_LIBRARY,
  MAX_LIBRARY_FILES,
  MAX_SKILL_INSTRUCTION_LENGTH,
  MAX_SKILLS,
  SKILL_ICONS,
  skillIcon,
  type Capability,
  type DocumentLibrary,
  type RecommendedRules,
  type ModelChoice,
  type Skill,
  type SkillIcon as Icon,
  type Skills,
} from '@sabiobra/contracts';
import { GripIcon } from '@/components/GripIcon';
import { SKILL_ICON_LABEL, SkillIcon } from '@/components/SkillIcon';
import { useDragOrder } from '@/hooks/use-drag-order';
import { useStored } from '@/hooks/use-stored';
import { loadModel, MODELS_KEY } from '@/utils/model-setting';
import { SKILL_TEMPLATES } from '@/utils/skill-templates';
import {
  addSkill,
  duplicateSkill,
  instructionCost,
  moveSkill,
  removeSkill,
  SkillEditError,
  skillProblems,
  skillSlots,
  toggleCapability,
  updateSkill,
} from '@/utils/skills';
import type { DocumentLibraryState } from './use-document-library';
import type { SkillsState } from './use-skills';
import { ConfirmButton } from './ConfirmButton';
import { KIND_TEXT, type Kind, type NewFile, Upload } from './Upload';
import { addFile } from '@/utils/library-edit';
import { factsWithMaterials, skillMaterials } from '@/utils/materials';
import { skillLine } from '@/utils/skill-line';

const loadChosenModel = () => loadModel(browser.storage.local);

const CAPABILITY_TEXT: Record<Capability, string> = {
  analyze: 'Check fit: requirements, your criteria, eligibility',
  cv: 'Tailored CV from a base CV',
  'cover-letter': 'Cover letter from a base letter',
  text: 'Text: an email, a message, an answer to a question',
};

/** What each template is for, on its card in "New skill". */
const TEMPLATE_TEXT: Record<string, string> = {
  'check-fit': 'Is this job for you, before anything else',
  'cv-for-job': 'A CV tailored from your base CV',
  'cv-and-letter': 'Both documents in one run',
  'recruiter-message': 'A short message in your voice',
};
const BLANK = 'blank';

/** The recommended rules of ADR 0007: what each keeps, and what the user takes on by switching it off. */
const RULE_TEXT: { rule: keyof RecommendedRules; label: string; on: string; off: string }[] = [
  {
    rule: 'keepFacts',
    label: 'Keep the facts of my CV',
    on: 'Employers, past job titles, dates, education, certificates and languages stay as in the base CV.',
    off: 'The CV may change them. Changes are marked in the panel and do not block the download.',
  },
  {
    rule: 'onlySupported',
    label: 'Only what my CV and background support',
    on: 'No skill, tool, project or result that you have not listed.',
    off: 'The CV, letter or text may claim what you have not listed, such as a reason to join. Check it before you send it.',
  },
  {
    rule: 'keepLength',
    label: 'Keep the length',
    on: 'Rewritten text is no longer than the text it replaces.',
    off: 'The CV may grow longer than the base CV.',
  },
];

/** A skill to open on the Skills tab, and when it was asked for, so that a second click opens it again. */
export type SkillFocus = { id: string; at: number };

/**
 * The Skills tab (canvas page "Skills"): a short list of the skills, in the order of Run; a skill
 * opens on a screen of its own, and "New skill" offers the templates. The app wraps the
 * instruction in its own rules (ADR 0004, decision 7).
 */
export function SkillsPage(props: {
  state: SkillsState;
  save: (skills: Skills) => Promise<void>;
  library: DocumentLibraryState;
  saveLibrary: (library: DocumentLibrary) => Promise<void>;
  focus: SkillFocus | null;
}) {
  const { state, save, saveLibrary } = props;
  const library = props.library.status === 'loaded' ? props.library.library : EMPTY_DOCUMENT_LIBRARY;
  const model = useStored([MODELS_KEY], loadChosenModel) ?? null;
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The open skill has changes not saved yet: leaving it asks first. */
  const [dirty, setDirty] = useState(false);
  /** Where the user asked to go while the open skill had unsaved changes: a skill, or the list. */
  const [leaving, setLeaving] = useState<{ to: string | null } | null>(null);
  const top = useRef<HTMLElement>(null);
  const skills = state.status === 'loaded' ? state.skills : null;
  const order = useDragOrder(
    skills?.skills.map((skill) => skill.id) ?? [],
    (id, index) => {
      if (skills !== null) void save(moveSkill(skills, id, index));
    },
    { byHandle: true },
  );
  /** The skill whose row asks whether to delete it. */
  const [deleting, setDeleting] = useState<string | null>(null);

  const go = (to: string | null) => {
    setLeaving(null);
    setDirty(false);
    setOpenId(to);
    setCreating(false);
    top.current?.scrollIntoView({ block: 'start' });
  };
  const ask = (to: string | null) => {
    // A skill deleted meanwhile has nothing left to lose.
    const stillOpen = skills?.skills.some((skill) => skill.id === openId) ?? false;
    if (dirty && stillOpen && to !== openId) setLeaving({ to });
    else go(to);
  };

  // Opened from its pencil on Run: the skill's screen, after asking about unsaved changes of another.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new request opens it, not a change of the draft.
  useEffect(() => {
    if (props.focus !== null) ask(props.focus.id);
  }, [props.focus]);

  if (state.status === 'loading' || skills === null) {
    if (state.status === 'loading') return <p role="status">Loading skills…</p>;
    return (
      <p role="alert">
        Your saved skills could not be read. They were left unchanged; nothing here can be edited until this is resolved.
      </p>
    );
  }

  const open = openId === null ? null : (skills.skills.find((skill) => skill.id === openId) ?? null);

  const create = async (templateId: string) => {
    try {
      const template = templateId === BLANK ? null : (SKILL_TEMPLATES.find((t) => t.id === templateId) ?? null);
      const next = addSkill(skills, template);
      await save(next);
      setError(null);
      go(next.skills[next.skills.length - 1]!.id);
    } catch (caught) {
      if (!(caught instanceof SkillEditError)) throw caught;
      setError(caught.message);
      setCreating(false);
    }
  };

  const leaveQuestion = leaving && (
    <div className="leave-question" role="alertdialog" aria-label="Unsaved changes">
      <span>This skill has unsaved changes.</span>
      <button type="button" className="danger" onClick={() => go(leaving.to)}>
        Discard them
      </button>
      <button type="button" className="quiet" onClick={() => setLeaving(null)}>
        Keep editing
      </button>
    </div>
  );

  if (open !== null) {
    return (
      <section ref={top} className="skill-screen" aria-label={`Skill "${open.name}"`}>
        {leaveQuestion}
        <SkillScreen
          key={open.id}
          skill={open}
          skills={skills}
          library={library}
          libraryLoaded={props.library.status === 'loaded'}
          saveLibrary={saveLibrary}
          model={model}
          save={save}
          onBack={() => ask(null)}
          onOpen={go}
          onDirty={setDirty}
        />
      </section>
    );
  }

  return (
    <section ref={top} aria-labelledby="skills-heading" className="skills-page">
      <div className="skills-head">
        <h2 id="skills-heading">Skills</h2>
        <button
          type="button"
          className="primary"
          onClick={() => setCreating(true)}
          disabled={skills.skills.length >= MAX_SKILLS}
          aria-haspopup="dialog"
        >
          + New skill
        </button>
      </div>
      <p className="lead">
        Skills are the buttons on Run, in this order. The app keeps its own rules around your instruction: it never invents
        employers, dates or skills, and treats the job page as data.
      </p>
      {skills.skills.length === 0 && <p>No skills yet. Start from a template with "New skill".</p>}
      {skills.skills.length > 0 && (
        <ol className="skill-rows" aria-label="Skills, in the order of Run">
          {skills.skills.map((skill, index) => {
            const problems = skillProblems(skill, library);
            return (
              <li
                key={skill.id}
                className={['skill-row', ...order.classes(skill.id, index)].join(' ')}
                {...order.item(skill.id, index, skill.name)}
              >
                {deleting === skill.id ? (
                  <div className="row-question" role="alertdialog" aria-label={`Delete skill "${skill.name}"`}>
                    <span>Delete "{skill.name}"? The library files stay.</span>
                    <button
                      type="button"
                      className="danger"
                      onClick={() => {
                        setDeleting(null);
                        void save(removeSkill(skills, skill.id));
                      }}
                    >
                      Delete
                    </button>
                    <button type="button" className="quiet" onClick={() => setDeleting(null)}>
                      Cancel
                    </button>
                  </div>
                ) : (
                  <>
                    <button type="button" className="skill-row-open" onClick={() => go(skill.id)}>
                      <span className="skill-tile">
                        <SkillIcon icon={skillIcon(skill)} />
                      </span>
                      <span className="skill-row-text">
                        <b>{skill.name}</b>
                        <small className={problems.length > 0 ? 'skill-problem' : undefined}>
                          {problems.length > 0 ? problems[0] : skillLine(skill.capabilities)}
                        </small>
                      </span>
                      {problems.length > 0 && <span className="badge badge-attention">Needs attention</span>}
                    </button>
                    <button
                      type="button"
                      className="row-delete"
                      aria-label={`Delete skill "${skill.name}"`}
                      title="Delete"
                      onClick={() => setDeleting(skill.id)}
                    >
                      <TrashIcon />
                    </button>
                    {skills.skills.length > 1 && (
                      // The row drags only by its dots, since a click on the row opens the skill.
                      <button
                        type="button"
                        className="row-handle"
                        aria-label={`Move skill "${skill.name}": drag the dots, or press the up or down arrow`}
                        title="Drag to change the order"
                        {...order.handle(skill.id, index)}
                      >
                        <GripIcon size={1.4} />
                      </button>
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ol>
      )}
      <p className="hint-line">
        {skills.skills.length} of {MAX_SKILLS} skills
        {skills.skills.length > 1 && ' · drag the dots to change the order, here or on Run'}
      </p>
      {error !== null && <p role="alert">{error}</p>}
      {creating && <TemplateSheet onCancel={() => setCreating(false)} onCreate={(id) => void create(id)} />}
    </section>
  );
}

/** "New skill": the templates as cards with their steps, Blank last; the chosen one opens ready to edit. */
function TemplateSheet(props: { onCancel: () => void; onCreate: (templateId: string) => void }) {
  const [chosen, setChosen] = useState(SKILL_TEMPLATES[0]?.id ?? BLANK);
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => first.current?.focus(), []);
  const cards = [
    ...SKILL_TEMPLATES.map((t) => ({ id: t.id, name: t.name, line: skillLine(t.capabilities), text: TEMPLATE_TEXT[t.id] })),
    { id: BLANK, name: 'Blank skill', line: null, text: 'Choose every step yourself' },
  ];
  return (
    <div className="sheet-layer">
      <button type="button" className="sheet-dim" aria-label="Close" tabIndex={-1} onClick={props.onCancel} />
      <form
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-skill-heading"
        onKeyDown={(event) => {
          if (event.key === 'Escape') props.onCancel();
        }}
        onSubmit={(event) => {
          event.preventDefault();
          props.onCreate(chosen);
        }}
      >
        <h3 id="new-skill-heading">Start from</h3>
        {cards.map((card, index) => (
          <label key={card.id} className={card.id === chosen ? 'template-card chosen' : 'template-card'}>
            <input
              ref={index === 0 ? first : undefined}
              type="radio"
              name="template"
              value={card.id}
              checked={card.id === chosen}
              onChange={() => setChosen(card.id)}
            />
            <span>
              <b>{card.name}</b>
              {card.line !== null && <small className="template-steps">{card.line}</small>}
              <small>{card.text}</small>
            </span>
          </label>
        ))}
        <p className="sheet-actions">
          <button type="button" className="quiet" onClick={props.onCancel}>
            Cancel
          </button>
          <button type="submit" className="primary">
            Create
          </button>
        </p>
      </form>
    </div>
  );
}

/** A numbered section of the skill screen, with a short summary next to its title. */
function Section(props: { n: number; title: string; summary?: string | undefined; children: ReactNode }) {
  return (
    <fieldset className="skill-section">
      <legend>
        <span className="section-number">{props.n}</span>
        {props.title}
        {props.summary !== undefined && <small> · {props.summary}</small>}
      </legend>
      {props.children}
    </fieldset>
  );
}

/** One skill on its own screen: numbered sections, and Save and Undo at the bottom while something changed. */
function SkillScreen(props: {
  skill: Skill;
  skills: Skills;
  library: DocumentLibrary;
  /** Uploads are offered only over a library that was read: saving over an unreadable one would replace it. */
  libraryLoaded: boolean;
  saveLibrary: (library: DocumentLibrary) => Promise<void>;
  model: ModelChoice | null;
  save: (skills: Skills) => Promise<void>;
  onBack: () => void;
  /** Opens another skill, or the list for null, without asking: the screen has nothing unsaved then. */
  onOpen: (id: string | null) => void;
  onDirty: (dirty: boolean) => void;
}) {
  const { skill, skills, library, libraryLoaded, saveLibrary, model, save, onBack, onOpen, onDirty } = props;
  const [uploading, setUploading] = useState<Kind | null>(null);
  const [draft, setDraft] = useState(skill);
  const [message, setMessage] = useState<{ text: string; alert: boolean } | null>(null);
  const [menu, setMenu] = useState(false);

  // Skills are read again on every save, even of another skill: only a change of this one replaces the draft.
  const savedText = JSON.stringify(skill);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the text stands for the skill.
  useEffect(() => setDraft(skill), [savedText]);

  const dirty = JSON.stringify(draft) !== savedText;
  useEffect(() => onDirty(dirty), [dirty, onDirty]);

  const problems = skillProblems(draft, library);
  const cost = instructionCost(draft.instruction, draft.capabilities, model?.model ?? '');
  // Materials go with every request, as the instruction does, so they cost the same way.
  const materials = instructionCost(
    factsWithMaterials('', skillMaterials(draft, library)),
    draft.capabilities,
    model?.model ?? '',
  );
  const change = (next: Skill) => {
    setDraft(next);
    setMessage(null);
  };

  const submit = async () => {
    try {
      const { id: _id, ...fields } = draft;
      await save(updateSkill(skills, skill.id, fields));
      setMessage({ text: 'Saved.', alert: false });
    } catch (caught) {
      if (!(caught instanceof SkillEditError)) throw caught;
      setMessage({ text: caught.message, alert: true });
    }
  };

  const duplicate = async () => {
    setMenu(false);
    try {
      const next = duplicateSkill(skills, skill.id);
      await save(next);
      onOpen(next.skills[next.skills.findIndex((s) => s.id === skill.id) + 1]!.id);
    } catch (caught) {
      if (!(caught instanceof SkillEditError)) throw caught;
      setMessage({ text: caught.message, alert: true });
    }
  };

  const toggleFile = (id: string) =>
    change({ ...draft, fileIds: draft.fileIds.includes(id) ? draft.fileIds.filter((f) => f !== id) : [...draft.fileIds, id] });

  // A text sample is not a material too: the same text would go to the model twice.
  const chooseLetterText = (id: string | null) =>
    change({ ...draft, letterTextId: id, fileIds: draft.fileIds.filter((fileId) => fileId !== id) });

  // A file added here joins the library at once and is picked for this skill when it has a place for its kind;
  // a letter put where a CV goes, for example, goes to its own place. The skill saves with Save.
  const addHere = async (file: NewFile, place: Kind) => {
    const next = addFile(library, file);
    await saveLibrary(next);
    const added = next.files[next.files.length - 1]!;
    setUploading(null);
    // A text added under "Sample letter" is the skill's text sample, not a material.
    if (place === 'letter' && added.kind === 'text') {
      chooseLetterText(added.id);
      return;
    }
    if (skillSlots(draft.capabilities).some((slot) => slot.kind === added.kind)) {
      change({ ...draft, fileIds: [...draft.fileIds, added.id] });
    } else {
      setMessage({
        text: `${added.fileName} was added to the library as a ${KIND_TEXT[added.kind].label.toLowerCase()}; this skill has no place for one.`,
        alert: false,
      });
    }
  };

  const slots = skillSlots(draft.capabilities);
  const chosenFiles = draft.fileIds.length + (draft.letterTextId === null ? 0 : 1);
  const rulesOn = RULE_TEXT.filter(({ rule }) => draft.rules[rule]).length;
  const writesCv = draft.capabilities.includes('cv');
  let n = 0;

  return (
    <>
      <div className="screen-bar">
        <button type="button" className="quiet back" onClick={onBack}>
          ‹ Skills
        </button>
        <h2>{skill.name}</h2>
        <span className="screen-menu">
          <button
            type="button"
            className="quiet icon"
            aria-label="More actions"
            aria-expanded={menu}
            onClick={() => setMenu(!menu)}
          >
            ⋯
          </button>
          {menu && (
            <span className="menu-pop">
              <button
                type="button"
                className="quiet"
                onClick={() => void duplicate()}
                disabled={skills.skills.length >= MAX_SKILLS}
              >
                Duplicate
              </button>
              <ConfirmButton
                label="Delete skill"
                question={`Delete "${skill.name}"? The library files stay.`}
                onConfirm={() => {
                  onOpen(null);
                  void save(removeSkill(skills, skill.id));
                }}
              />
            </span>
          )}
        </span>
      </div>

      {problems.length > 0 && (
        <div className="warn-box">
          <b>Before it can run:</b>
          <ul aria-label="Before this skill can run">
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </div>
      )}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Section n={++n} title="Name and icon">
          <div className="name-row">
            <IconPicker
              icon={skillIcon(draft)}
              chosen={draft.icon !== undefined}
              onChoose={(icon) => change({ ...draft, icon })}
            />
            <input
              type="text"
              aria-label="Name"
              value={draft.name}
              onChange={(event) => change({ ...draft, name: event.target.value })}
              maxLength={60}
            />
          </div>
        </Section>

        <Section n={++n} title="Steps" summary="in this order">
          {CAPABILITIES.map((capability) => (
            <div key={capability}>
              <label>
                <input
                  type="checkbox"
                  checked={draft.capabilities.includes(capability)}
                  onChange={() => change(toggleCapability(draft, capability))}
                />{' '}
                {CAPABILITY_TEXT[capability]}
              </label>
              {capability === 'analyze' && (
                <label className="sub-option">
                  <input
                    type="checkbox"
                    checked={draft.stopWhenNotFit}
                    disabled={!draft.capabilities.includes('analyze')}
                    onChange={(event) => change({ ...draft, stopWhenNotFit: event.target.checked })}
                  />{' '}
                  Stop when the job is not a fit
                </label>
              )}
            </div>
          ))}
          {(draft.capabilities.includes('cover-letter') || draft.capabilities.includes('text')) && (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={draft.readPage}
                  onChange={(event) => change({ ...draft, readPage: event.target.checked })}
                />{' '}
                Read the page for the letter and text
              </label>
              <p>
                <small>
                  The letter and text can then use what the page says about the company and answer its questions, such as why you
                  want to join; the panel shows the quotes to check. About 2–6k more input tokens a request.
                </small>
              </p>
            </>
          )}
        </Section>

        {/* One place per document the skill writes, and materials for any skill (ADR 0009). */}
        <Section n={++n} title="Starts from" summary={`${chosenFiles} chosen`}>
          {slots.map((slot) => {
            const files = library.files.filter((file) => file.kind === slot.kind);
            return (
              <div key={slot.kind} className="slot">
                <h4>{slot.label}</h4>
                <p>
                  <small>{slot.hint}</small>
                </p>
                {files.length === 0 && (
                  <p>
                    <small>Nothing of this kind in the library yet ({KIND_TEXT[slot.kind].hint}).</small>
                  </p>
                )}
                {files.map((file) => (
                  <label key={file.id}>
                    <input
                      type="checkbox"
                      checked={draft.fileIds.includes(file.id)}
                      disabled={file.id === draft.letterTextId}
                      onChange={() => toggleFile(file.id)}
                    />{' '}
                    {file.fileName}
                    {file.id === draft.letterTextId && <small> · the sample letter</small>}
                  </label>
                ))}
                {slot.kind === 'letter' && (
                  <label className="field">
                    <span>Or a text sample, for its voice only</span>
                    <select
                      value={draft.letterTextId ?? ''}
                      onChange={(event) => chooseLetterText(event.target.value === '' ? null : event.target.value)}
                    >
                      <option value="">None</option>
                      {library.files
                        .filter((file) => file.kind === 'text')
                        .map((file) => (
                          <option key={file.id} value={file.id}>
                            {file.fileName}
                          </option>
                        ))}
                    </select>
                    <small>A PDF letter above wins over it; without either the letter follows a plain structure.</small>
                  </label>
                )}
                {slot.kind === 'text' && materials.tokens > 0 && (
                  <p>
                    <small>
                      About {materials.tokens} tokens, sent with each of up to {materials.requests} requests of a run
                      {materials.usd !== null && ` · about ${materials.usd.toFixed(4)} per run`}
                    </small>
                  </p>
                )}
                {uploading === slot.kind ? (
                  <Upload kind={slot.kind} onAdd={(file) => addHere(file, slot.kind)} />
                ) : (
                  <button
                    type="button"
                    className="quiet"
                    onClick={() => setUploading(slot.kind)}
                    disabled={!libraryLoaded || library.files.length >= MAX_LIBRARY_FILES}
                  >
                    {slot.kind === 'text' ? '+ Add text' : slot.kind === 'letter' ? '+ Upload a PDF or text' : '+ Upload a PDF'}
                  </button>
                )}
              </div>
            );
          })}
        </Section>

        {writesCv && (
          <Section n={++n} title="CV rules" summary={`${rulesOn} of ${RULE_TEXT.length} on`}>
            <details className="rules">
              <summary>Change</summary>
              <p>
                <small>
                  On by default. Your instruction cannot override a rule that is on; switch it off to decide yourself.
                </small>
              </p>
              {RULE_TEXT.map(({ rule, label, on, off }) => (
                <div key={rule} className="rule">
                  <label>
                    <input
                      type="checkbox"
                      checked={draft.rules[rule]}
                      onChange={(event) => change({ ...draft, rules: { ...draft.rules, [rule]: event.target.checked } })}
                    />{' '}
                    {label}
                  </label>
                  <small className={draft.rules[rule] ? undefined : 'rule-off'}>{draft.rules[rule] ? on : off}</small>
                </div>
              ))}
            </details>
          </Section>
        )}

        <Section n={++n} title="Instruction" summary={`about ${cost.tokens} tokens`}>
          <label>
            <span className="visually-hidden">Instruction</span>
            <small>Any language; for example what to stress, length, tone, the file name.</small>
            <textarea
              value={draft.instruction}
              onChange={(event) => change({ ...draft, instruction: event.target.value })}
              maxLength={MAX_SKILL_INSTRUCTION_LENGTH}
              className="auto-grow"
            />
          </label>
          <small>
            {draft.instruction.length}/{MAX_SKILL_INSTRUCTION_LENGTH} · sent with each of up to {cost.requests} requests of a run
            {model === null
              ? ' · choose a model in the side panel to see the cost'
              : cost.usd === null
                ? ` · no price known for ${model.model}`
                : ` · about $${cost.usd.toFixed(4)} per run on ${model.model}, less with the prompt cache`}
          </small>
        </Section>

        {(dirty || message !== null) && (
          <div className="save-bar">
            {message !== null ? (
              <span role={message.alert ? 'alert' : 'status'}>{message.text}</span>
            ) : (
              <span>Unsaved changes</span>
            )}
            <button type="button" className="quiet" onClick={() => change(skill)} disabled={!dirty}>
              Undo
            </button>
            <button type="submit" className="primary" disabled={!dirty}>
              Save skill
            </button>
          </div>
        )}
      </form>
    </>
  );
}

/**
 * The icon before the name: opens the set in a popover. "By steps" leaves the choice to the skill's
 * last step, so the icon follows the steps.
 */
function IconPicker(props: { icon: Icon; chosen: boolean; onChoose: (icon: Icon | undefined) => void }) {
  const [opened, setOpened] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!opened) return;
    const close = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpened(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpened(false);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', onKey);
    };
  }, [opened]);

  const choose = (icon: Icon | undefined) => {
    props.onChoose(icon);
    setOpened(false);
  };

  return (
    <div ref={box} className="icon-picker">
      <button
        type="button"
        className="icon-pick"
        aria-label={`Icon: ${SKILL_ICON_LABEL[props.icon]}${props.chosen ? '' : ', by steps'}. Change`}
        aria-expanded={opened}
        onClick={() => setOpened(!opened)}
      >
        <SkillIcon icon={props.icon} />
      </button>
      {opened && (
        <fieldset className="icon-pop">
          <legend className="visually-hidden">Icons</legend>
          <span className="icon-grid">
            {SKILL_ICONS.map((icon) => (
              <button
                key={icon}
                type="button"
                className="icon-choice"
                aria-label={SKILL_ICON_LABEL[icon]}
                title={SKILL_ICON_LABEL[icon]}
                aria-pressed={props.chosen && icon === props.icon}
                onClick={() => choose(icon)}
              >
                <SkillIcon icon={icon} />
              </button>
            ))}
          </span>
          <button type="button" className="quiet by-steps" aria-pressed={!props.chosen} onClick={() => choose(undefined)}>
            By steps
          </button>
        </fieldset>
      )}
    </div>
  );
}

/** A bin: deletes the skill, after asking in its row. */
function TrashIcon() {
  return (
    <svg
      width="13"
      height="13"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 7h16M10 11v6M14 11v6M5.5 7l1 13h11l1-13M9 7V4h6v3" />
    </svg>
  );
}
