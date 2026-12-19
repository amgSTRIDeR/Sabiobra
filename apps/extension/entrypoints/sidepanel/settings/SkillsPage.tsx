import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  CAPABILITIES,
  EMPTY_DOCUMENT_LIBRARY,
  MAX_LIBRARY_FILES,
  MAX_SKILL_INSTRUCTION_LENGTH,
  MAX_SKILLS,
  type Capability,
  type DocumentLibrary,
  type RecommendedRules,
  type ModelChoice,
  type Skill,
  type Skills,
} from '@sabiobra/contracts';
import { useStored } from '@/hooks/use-stored';
import { loadModel, MODELS_KEY } from '@/utils/model-setting';
import { SKILL_TEMPLATES } from '@/utils/skill-templates';
import {
  addSkill,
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
 * Settings → Skills: buttons the user configures from capabilities, library files and an
 * instruction (ADR 0004, decision 7). The app wraps the instruction in its own rules.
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
  const [templateId, setTemplateId] = useState<string>(SKILL_TEMPLATES[0]?.id ?? '');
  const [error, setError] = useState<string | null>(null);
  // A card drags only while its handle is held, so text in its fields can still be selected.
  const [grabbed, setGrabbed] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  /** Where the dragged card would go, as a place between cards: 0 before the first. */
  const [dropAt, setDropAt] = useState<number | null>(null);

  if (state.status === 'loading') return <p role="status">Loading skills…</p>;
  if (state.status === 'unreadable') {
    return (
      <p role="alert">
        Your saved skills could not be read. They were left unchanged; nothing here can be edited until this is resolved.
      </p>
    );
  }
  const { skills } = state;

  const add = async (fromTemplate: boolean) => {
    try {
      const template = fromTemplate ? (SKILL_TEMPLATES.find((t) => t.id === templateId) ?? null) : null;
      await save(addSkill(skills, template));
      setError(null);
    } catch (caught) {
      if (!(caught instanceof SkillEditError)) throw caught;
      setError(caught.message);
    }
  };

  const move = (id: string, index: number) => void save(moveSkill(skills, id, index));
  const endDrag = () => {
    setGrabbed(null);
    setDragging(null);
    setDropAt(null);
  };
  const from = dragging === null ? -1 : skills.skills.findIndex((skill) => skill.id === dragging);
  // A place next to the dragged card leaves the order as it is, so it shows no mark.
  const shownDrop = dropAt === null || from < 0 || dropAt === from || dropAt === from + 1 ? null : dropAt;
  const drop = () => {
    if (dragging !== null && shownDrop !== null) move(dragging, shownDrop > from ? shownDrop - 1 : shownDrop);
    endDrag();
  };

  return (
    <section aria-labelledby="skills-heading">
      <h2 id="skills-heading">Skills</h2>
      <p>
        A skill is a button in the side panel: what it does, which files it starts from, and your instruction. The app keeps its
        own rules around your instruction: it never invents employers, dates or skills, and treats the job page as data. This
        version runs every part: the fit check, CVs, cover letters and texts. At most {MAX_SKILLS} skills.
      </p>
      {skills.skills.length === 0 && <p>No skills yet. Start from a template.</p>}
      {skills.skills.length > 1 && (
        <p className="hint-line">The side panel shows the skills in this order. Drag a card by its handle to move it.</p>
      )}
      <ol className="skill-order" aria-label="Skills, in the order of the side panel">
        {skills.skills.map((skill, index) => (
          <li
            key={skill.id}
            className={[
              'skill-slot',
              shownDrop === index && 'drop-before',
              shownDrop === skills.skills.length && index === skills.skills.length - 1 && 'drop-after',
              dragging === skill.id && 'dragging',
            ]
              .filter(Boolean)
              .join(' ')}
            draggable={grabbed === skill.id}
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData('text/plain', skill.name);
              setDragging(skill.id);
            }}
            onDragOver={(event) => {
              if (dragging === null) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = 'move';
              const box = event.currentTarget.getBoundingClientRect();
              setDropAt(index + (event.clientY > box.top + box.height / 2 ? 1 : 0));
            }}
            onDrop={(event) => {
              event.preventDefault();
              drop();
            }}
            onDragEnd={endDrag}
          >
            <SkillCard
              skill={skill}
              skills={skills}
              library={library}
              libraryLoaded={props.library.status === 'loaded'}
              saveLibrary={saveLibrary}
              focus={props.focus?.id === skill.id ? props.focus.at : null}
              model={model}
              save={save}
              handle={
                skills.skills.length > 1 && (
                  <button
                    type="button"
                    className="quiet icon drag-handle"
                    aria-label={`Move skill "${skill.name}": drag it, or press the up or down arrow`}
                    title="Drag to change the order"
                    onPointerDown={() => setGrabbed(skill.id)}
                    onPointerUp={() => setGrabbed(null)}
                    onKeyDown={(event) => {
                      const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
                      if (step === 0) return;
                      event.preventDefault();
                      move(skill.id, index + step);
                    }}
                  >
                    <GripIcon />
                  </button>
                )
              }
            />
          </li>
        ))}
      </ol>
      {/* The template and the button that adds it sit together, so the button names what it adds. */}
      <fieldset>
        <legend>Add a skill</legend>
        <div className="template-pick">
          <select value={templateId} onChange={(event) => setTemplateId(event.target.value)} aria-label="Template">
            {SKILL_TEMPLATES.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <button type="button" className="primary" onClick={() => void add(true)}>
            Add
          </button>
        </div>
        <p>
          <small>Starts from the template; you can change everything after.</small>
        </p>
        <button type="button" className="quiet" onClick={() => void add(false)}>
          + Blank skill
        </button>
      </fieldset>
      {error !== null && <p role="alert">{error}</p>}
    </section>
  );
}

function SkillCard(props: {
  skill: Skill;
  skills: Skills;
  library: DocumentLibrary;
  /** Uploads are offered only over a library that was read: saving over an unreadable one would replace it. */
  libraryLoaded: boolean;
  saveLibrary: (library: DocumentLibrary) => Promise<void>;
  model: ModelChoice | null;
  save: (skills: Skills) => Promise<void>;
  /** When this changes to a time, the card opens and scrolls into view; null otherwise. */
  focus: number | null;
  /** The handle that moves the card, when there is more than one skill. */
  handle?: ReactNode;
}) {
  const { skill, skills, library, libraryLoaded, saveLibrary, model, save, focus, handle } = props;
  const card = useRef<HTMLDivElement>(null);
  const details = useRef<HTMLDetailsElement>(null);

  // Opened from its pencil in the run: the card opens and comes into view.
  useEffect(() => {
    if (focus === null || details.current === null) return;
    details.current.open = true;
    card.current?.scrollIntoView({ block: 'start' });
  }, [focus]);
  const [uploading, setUploading] = useState<Kind | null>(null);
  const [draft, setDraft] = useState(skill);
  const [message, setMessage] = useState<{ text: string; alert: boolean } | null>(null);

  // Skills are read again on every save, even of another skill: only a change of this one replaces the draft.
  const savedText = JSON.stringify(skill);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the text stands for the skill.
  useEffect(() => setDraft(skill), [savedText]);

  const dirty = JSON.stringify(draft) !== JSON.stringify(skill);
  const problems = skillProblems(draft, library);
  // The saved skill is what the side panel runs: its problems mark the card while it is closed.
  const saved = skillProblems(skill, library);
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

  return (
    <div className="skill-card" ref={card}>
      {handle}
      <ConfirmButton
        icon
        className="card-remove"
        label={`Delete skill "${skill.name}"`}
        question={`Delete "${skill.name}"? The library files stay.`}
        onConfirm={() => void save(removeSkill(skills, skill.id))}
      />
      <details ref={details}>
        <summary>
          {skill.name}
          {saved.length > 0 && <span className="badge badge-attention">Needs attention</span>}
          {/* The run shows only the name, so what the skill does is told here. */}
          <small className="skill-line">{skillLine(skill.capabilities)}</small>
          {saved.length > 0 && (
            <small className="skill-line skill-problem">
              {saved[0]}
              {saved.length > 1 && ` (+${saved.length - 1} more)`}
            </small>
          )}
        </summary>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <label>
            Name{' '}
            <input
              type="text"
              value={draft.name}
              onChange={(event) => change({ ...draft, name: event.target.value })}
              maxLength={60}
            />
          </label>

          <fieldset>
            <legend>What it does, in this order</legend>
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
              </div>
            ))}
            <label>
              <input
                type="checkbox"
                checked={draft.stopWhenNotFit}
                disabled={!draft.capabilities.includes('analyze')}
                onChange={(event) => change({ ...draft, stopWhenNotFit: event.target.checked })}
              />{' '}
              Stop when the job is not a fit
            </label>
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
                    The letter and text can then use what the page says about the company and answer its questions, such as why
                    you want to join; the panel shows the quotes to check. About 2–6k more input tokens a request.
                  </small>
                </p>
              </>
            )}
          </fieldset>

          {draft.capabilities.includes('cv') && (
            <fieldset>
              <legend>Recommended rules</legend>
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
            </fieldset>
          )}

          {/* One place per document the skill writes, and materials for any skill (ADR 0009). */}
          {skillSlots(draft.capabilities).map((slot) => {
            const files = library.files.filter((file) => file.kind === slot.kind);
            return (
              <fieldset key={slot.kind}>
                <legend>{slot.label}</legend>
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
              </fieldset>
            );
          })}

          <label>
            Instruction — any language; for example what to stress, length, tone, the file name
            <textarea
              value={draft.instruction}
              onChange={(event) => change({ ...draft, instruction: event.target.value })}
              maxLength={MAX_SKILL_INSTRUCTION_LENGTH}
              className="auto-grow"
            />
          </label>
          <small>
            {draft.instruction.length}/{MAX_SKILL_INSTRUCTION_LENGTH} · about {cost.tokens} tokens, sent with each of up to{' '}
            {cost.requests} requests of a run
            {model === null
              ? ' · choose a model in the side panel to see the cost'
              : cost.usd === null
                ? ` · no price known for ${model.model}`
                : ` · about $${cost.usd.toFixed(4)} per run on ${model.model}, less with the prompt cache`}
          </small>

          {problems.length > 0 && (
            <ul className="skill-problems" aria-label="Before this skill can run">
              {problems.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          )}

          <p>
            <button type="submit" className="primary" disabled={!dirty}>
              Save skill
            </button>{' '}
            <button type="button" onClick={() => change(skill)} disabled={!dirty}>
              Undo changes
            </button>{' '}
            {message && <span role={message.alert ? 'alert' : 'status'}>{message.text}</span>}
          </p>
        </form>
      </details>
    </div>
  );
}

/** Six dots: the handle a card is dragged by. */
function GripIcon() {
  return (
    <svg width="10" height="14" viewBox="0 0 10 14" aria-hidden="true">
      {[2, 7, 12].flatMap((y) => [2.5, 7.5].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.3" fill="currentColor" />))}
    </svg>
  );
}
