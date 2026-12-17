import { markupToRuns, type CvBlock, type CvDocument, type TextRun } from '@sabiobra/contracts';
import type { BlockChange, CvChanges } from './cv-patch';
import { fixedFactViolations } from './fixed-facts';

/**
 * The tailored CV as the user edits it in the side panel before the download (PROJECT.md §10.2):
 * the document and its changes against the base CV, laid out alike. Every function returns a new
 * draft and leaves the one it is given as it was.
 */
export interface CvDraft {
  document: CvDocument;
  changes: CvChanges;
}

export type BlockLine = { type: 'block'; section: number; block: number };
/** A line of the draft by its position: the headline, or a block of a section. */
export type DraftLine = { type: 'headline' } | BlockLine;

/** The text of a line in markup (`runsToMarkup`); an entry has its title and dates apart. */
export type LineText = string | { title: string; dates: string };

export type DraftEdit = { ok: true; draft: CvDraft } | { ok: false; message: string };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The base version of a line: null for a line that is not in the base CV. */
function original(block: CvBlock, change: BlockChange | null): CvBlock | null {
  if (change === null || change.kind === 'moved') return block;
  return change.kind === 'added' ? null : change.original;
}

function parseLine(text: LineText, kind: CvBlock['kind']): { ok: true; block: CvBlock } | { ok: false; message: string } {
  if (typeof text === 'string') {
    if (kind === 'entry') throw new Error('An entry is edited as its title and dates');
    const runs = markupToRuns(text);
    return runs.ok ? { ok: true, block: { kind, runs: runs.runs } } : runs;
  }
  if (kind !== 'entry') throw new Error('Only an entry has a title and dates');
  const title = markupToRuns(text.title);
  if (!title.ok) return title;
  if (text.dates.trim() === '') return { ok: true, block: { kind, title: title.runs, dates: [] } };
  const dates = markupToRuns(text.dates);
  return dates.ok ? { ok: true, block: { kind, title: title.runs, dates: dates.runs } } : dates;
}

function withBlocks(
  draft: CvDraft,
  sectionIndex: number,
  update: (blocks: CvBlock[], changes: (BlockChange | null)[]) => void,
): CvDraft {
  const next = structuredClone(draft);
  update(next.document.sections[sectionIndex]!.blocks, next.changes.blocks[sectionIndex]!);
  return next;
}

/** Replaces the text of a line; a line back to its base text loses its mark. */
export function editLine(draft: CvDraft, line: DraftLine, text: LineText): DraftEdit {
  if (line.type === 'headline') {
    if (typeof text !== 'string') throw new Error('The headline is one line of text');
    const runs = markupToRuns(text);
    if (!runs.ok) return runs;
    const next = structuredClone(draft);
    const base: TextRun[] = next.changes.headline?.original ?? next.document.header.lines[0]!;
    next.document.header.lines[0] = runs.runs;
    next.changes.headline = same(runs.runs, base) ? null : { kind: 'edited', original: base };
    return { ok: true, draft: next };
  }

  const block = draft.document.sections[line.section]!.blocks[line.block]!;
  const parsed = parseLine(text, block.kind);
  if (!parsed.ok) return parsed;
  const next = withBlocks(draft, line.section, (blocks, changes) => {
    const base = original(blocks[line.block]!, changes[line.block]!);
    blocks[line.block] = parsed.block;
    changes[line.block] = base !== null && same(parsed.block, base) ? null : { kind: 'edited', original: base };
  });
  return { ok: true, draft: next };
}

/** Adds a line after the given one: a bullet after an entry or a bullet, a paragraph after a paragraph. */
export function insertLine(draft: CvDraft, after: BlockLine, text: string): DraftEdit {
  const anchor = draft.document.sections[after.section]!.blocks[after.block]!;
  const parsed = parseLine(text, anchor.kind === 'paragraph' ? 'paragraph' : 'bullet');
  if (!parsed.ok) return parsed;
  const next = withBlocks(draft, after.section, (blocks, changes) => {
    blocks.splice(after.block + 1, 0, parsed.block);
    changes.splice(after.block + 1, 0, { kind: 'edited', original: null });
  });
  return { ok: true, draft: next };
}

/** Takes a line out; a line of the base CV counts as removed. */
export function deleteLine(draft: CvDraft, at: BlockLine): CvDraft {
  let inBase = false;
  const next = withBlocks(draft, at.section, (blocks, changes) => {
    const [block] = blocks.splice(at.block, 1);
    const [change] = changes.splice(at.block, 1);
    inBase = original(block!, change ?? null) !== null;
  });
  if (inBase) next.changes.removed += 1;
  return next;
}

/** Puts back the base version of a changed or edited line. */
export function restoreOriginal(draft: CvDraft, line: DraftLine): CvDraft {
  if (line.type === 'headline') {
    const next = structuredClone(draft);
    if (next.changes.headline !== null) next.document.header.lines[0] = next.changes.headline.original;
    next.changes.headline = null;
    return next;
  }
  return withBlocks(draft, line.section, (blocks, changes) => {
    const base = original(blocks[line.block]!, changes[line.block]!);
    if (base === null) throw new Error('This line is not in the base CV');
    blocks[line.block] = base;
    changes[line.block] = null;
  });
}

/**
 * Fixed facts of the draft that differ from the base CV, split by who changed them (ADR 0007):
 * `blocking` are those the tailoring changed and that still differ, which block the download while
 * the skill keeps the facts; `yours` are those only the user's edits changed, which never block.
 */
export function draftFactNotes(
  base: CvDocument,
  tailoringViolations: readonly string[],
  document: CvDocument,
): { blocking: string[]; yours: string[] } {
  const current = fixedFactViolations(base, document);
  return {
    blocking: current.filter((violation) => tailoringViolations.includes(violation)),
    yours: current.filter((violation) => !tailoringViolations.includes(violation)),
  };
}
