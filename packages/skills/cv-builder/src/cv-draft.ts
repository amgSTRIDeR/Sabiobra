import { markupToRuns, type CvBlock, type CvDocument, type TextRun } from '@sabiobra/contracts';
import type { BlockChange, CvChanges } from './cv-patch';
import { fixedFactViolations } from './fixed-facts';

/** The most header lines a CV has (`documentHeaderSchema`). */
const MAX_HEADER_LINES = 6;

/** How a header line differs from the base CV: `original` is null for a line the user added. */
export type HeaderLineChange = { kind: 'changed' | 'edited'; original: TextRun[] | null };

/**
 * The tailored CV as the user edits it in the side panel before the download (PROJECT.md §10.2):
 * the document and how each part differs from the base CV, laid out alike. Every function returns a
 * new draft and leaves the one it is given as it was.
 */
export interface CvDraft {
  document: CvDocument;
  /** The blocks of each section and the base blocks taken out, header lines included. */
  changes: Pick<CvChanges, 'blocks' | 'removed'>;
  /** The base name when the user changed it. */
  name: string | null;
  /** One per header line. */
  lines: (HeaderLineChange | null)[];
  /** The base heading of each section the user renamed. */
  headings: (string | null)[];
}

export type BlockLine = { type: 'block'; section: number; block: number };
export type HeaderLine = { type: 'header'; line: number };
export type HeadingLine = { type: 'heading'; section: number };
/** A line of the draft by its position. */
export type DraftLine = { type: 'name' } | HeaderLine | HeadingLine | BlockLine;

/** The text of a line: markup (`runsToMarkup`), plain text for the name and headings; an entry has its title and dates apart. */
export type LineText = string | { title: string; dates: string };

export type DraftEdit = { ok: true; draft: CvDraft } | { ok: false; message: string };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The draft of a tailored CV before any edit: the headline the tailoring replaced is marked. */
export function startDraft(document: CvDocument, changes: CvChanges): CvDraft {
  return {
    document,
    changes: { blocks: changes.blocks, removed: changes.removed },
    name: null,
    lines: document.header.lines.map((_, index) => (index === 0 ? changes.headline : null)),
    headings: document.sections.map(() => null),
  };
}

/** The base version of a block: null for a line that is not in the base CV. */
function originalBlock(block: CvBlock, change: BlockChange | null): CvBlock | null {
  if (change === null || change.kind === 'moved') return block;
  return change.kind === 'added' ? null : change.original;
}

/** The base version of a header line: null for a line the user added. */
function originalLine(runs: TextRun[], change: HeaderLineChange | null): TextRun[] | null {
  return change === null ? runs : change.original;
}

type Parsed<T> = { ok: true; value: T } | { ok: false; message: string };

function parseBlock(text: LineText, kind: CvBlock['kind']): Parsed<CvBlock> {
  if (typeof text !== 'string') {
    if (kind !== 'entry') throw new Error('Only an entry has a title and dates');
    const title = markupToRuns(text.title);
    if (!title.ok) return title;
    if (text.dates.trim() === '') return { ok: true, value: { kind, title: title.runs, dates: [] } };
    const dates = markupToRuns(text.dates);
    return dates.ok ? { ok: true, value: { kind, title: title.runs, dates: dates.runs } } : dates;
  }
  const runs = markupToRuns(text);
  if (!runs.ok) return runs;
  return { ok: true, value: kind === 'entry' ? { kind, title: runs.runs, dates: [] } : { kind, runs: runs.runs } };
}

function parseRuns(text: LineText): Parsed<TextRun[]> {
  if (typeof text !== 'string') throw new Error('A header line is one line of text');
  const runs = markupToRuns(text);
  return runs.ok ? { ok: true, value: runs.runs } : runs;
}

/** The name or a heading: plain text of up to 100 characters (`documentHeaderSchema`, `cvSectionSchema`). */
function parsePlain(text: LineText, what: 'name' | 'heading'): Parsed<string> {
  if (typeof text !== 'string') throw new Error(`The ${what} is one line of text`);
  const value = text.replace(/\s+/g, ' ').trim();
  if (value === '') return { ok: false, message: `The ${what} cannot be empty.` };
  if (value.length > 100) return { ok: false, message: `The ${what} is longer than 100 characters.` };
  return { ok: true, value };
}

/** Replaces the text of a line; a line back to its base text loses its mark. */
export function editLine(draft: CvDraft, line: DraftLine, text: LineText): DraftEdit {
  const next = structuredClone(draft);
  if (line.type === 'name') {
    const name = parsePlain(text, 'name');
    if (!name.ok) return name;
    const base = next.name ?? next.document.header.name;
    next.document.header.name = name.value;
    next.name = name.value === base ? null : base;
  } else if (line.type === 'heading') {
    const heading = parsePlain(text, 'heading');
    if (!heading.ok) return heading;
    const section = next.document.sections[line.section]!;
    const base = next.headings[line.section] ?? section.heading;
    section.heading = heading.value;
    next.headings[line.section] = heading.value === base ? null : base;
  } else if (line.type === 'header') {
    const runs = parseRuns(text);
    if (!runs.ok) return runs;
    const lines = next.document.header.lines;
    const base = originalLine(lines[line.line]!, next.lines[line.line] ?? null);
    lines[line.line] = runs.value;
    next.lines[line.line] = base !== null && same(runs.value, base) ? null : { kind: 'edited', original: base };
  } else {
    const blocks = next.document.sections[line.section]!.blocks;
    const changes = next.changes.blocks[line.section]!;
    const block = parseBlock(text, blocks[line.block]!.kind);
    if (!block.ok) return block;
    const base = originalBlock(blocks[line.block]!, changes[line.block] ?? null);
    blocks[line.block] = block.value;
    changes[line.block] = base !== null && same(block.value, base) ? null : { kind: 'edited', original: base };
  }
  return { ok: true, draft: next };
}

/**
 * Adds a line after the given one: a header line after a header line; under a heading, a line of
 * the kind that comes first in the section (a paragraph in an empty one); a bullet after an entry
 * or a bullet, a paragraph after a paragraph.
 */
export function insertLine(draft: CvDraft, after: HeaderLine | HeadingLine | BlockLine, text: string): DraftEdit {
  const next = structuredClone(draft);
  if (after.type === 'header') {
    if (next.document.header.lines.length >= MAX_HEADER_LINES)
      return { ok: false, message: `The header holds up to ${MAX_HEADER_LINES} lines.` };
    const runs = parseRuns(text);
    if (!runs.ok) return runs;
    next.document.header.lines.splice(after.line + 1, 0, runs.value);
    next.lines.splice(after.line + 1, 0, { kind: 'edited', original: null });
    return { ok: true, draft: next };
  }

  const blocks = next.document.sections[after.section]!.blocks;
  const index = after.type === 'heading' ? 0 : after.block + 1;
  const kind =
    after.type === 'heading'
      ? (blocks[0]?.kind ?? 'paragraph')
      : blocks[after.block]!.kind === 'paragraph'
        ? 'paragraph'
        : 'bullet';
  const block = parseBlock(text, kind);
  if (!block.ok) return block;
  blocks.splice(index, 0, block.value);
  next.changes.blocks[after.section]!.splice(index, 0, { kind: 'edited', original: null });
  return { ok: true, draft: next };
}

/** Takes out a header line or a block; a line of the base CV counts as removed. */
export function deleteLine(draft: CvDraft, at: HeaderLine | BlockLine): CvDraft {
  const next = structuredClone(draft);
  let inBase: boolean;
  if (at.type === 'header') {
    const [runs] = next.document.header.lines.splice(at.line, 1);
    const [change] = next.lines.splice(at.line, 1);
    inBase = originalLine(runs!, change ?? null) !== null;
  } else {
    const [block] = next.document.sections[at.section]!.blocks.splice(at.block, 1);
    const [change] = next.changes.blocks[at.section]!.splice(at.block, 1);
    inBase = originalBlock(block!, change ?? null) !== null;
  }
  if (inBase) next.changes.removed += 1;
  return next;
}

/** Puts back the base version of a changed or edited line. */
export function restoreOriginal(draft: CvDraft, line: DraftLine): CvDraft {
  const next = structuredClone(draft);
  const missing = () => new Error('This line is not in the base CV');
  if (line.type === 'name') {
    next.document.header.name = next.name ?? next.document.header.name;
    next.name = null;
  } else if (line.type === 'heading') {
    const section = next.document.sections[line.section]!;
    section.heading = next.headings[line.section] ?? section.heading;
    next.headings[line.section] = null;
  } else if (line.type === 'header') {
    const base = originalLine(next.document.header.lines[line.line]!, next.lines[line.line] ?? null);
    if (base === null) throw missing();
    next.document.header.lines[line.line] = base;
    next.lines[line.line] = null;
  } else {
    const blocks = next.document.sections[line.section]!.blocks;
    const changes = next.changes.blocks[line.section]!;
    const base = originalBlock(blocks[line.block]!, changes[line.block] ?? null);
    if (base === null) throw missing();
    blocks[line.block] = base;
    changes[line.block] = null;
  }
  return next;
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
