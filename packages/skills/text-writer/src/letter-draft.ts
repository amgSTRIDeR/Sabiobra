import { type LetterDocument, markupToRuns, plainText, runsToMarkup, type TextRun } from '@sabiobra/contracts';

/** As `documentHeaderSchema` and `letterDocumentSchema` hold them. */
const MAX_HEADER_LINES = 6;
const MAX_PARAGRAPH_LINES = 20;
const MAX_PARAGRAPHS = 40;

/** A part the user changed: `original` is the version before, null for a part the user added. */
export type LetterChange<T> = { original: T | null };

/**
 * The written letter as the user edits it in the side panel before the copy or the download
 * (PROJECT.md §10.3). The base of every part is the letter as written: the sample's header and the
 * model's paragraphs. Every function returns a new draft and leaves the one it is given as it was.
 */
export interface LetterDraft {
  document: LetterDocument;
  /** The base name when the user changed it. */
  name: string | null;
  /** One per header line. */
  lines: (LetterChange<TextRun[]> | null)[];
  /** One per paragraph. */
  paragraphs: (LetterChange<TextRun[][]> | null)[];
  /** Base header lines and paragraphs the user deleted. */
  removed: number;
}

/** A part of the letter by its position: a paragraph is edited as a whole, its lines one per text line. */
export type LetterLine = { type: 'name' } | { type: 'header'; line: number } | { type: 'paragraph'; paragraph: number };
/** A part another can be added after or deleted: not the name. */
export type LetterPart = Exclude<LetterLine, { type: 'name' }>;

export type LetterDraftEdit = { ok: true; draft: LetterDraft } | { ok: false; message: string };

type Parsed<T> = { ok: true; value: T } | { ok: false; message: string };

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function startLetterDraft(document: LetterDocument): LetterDraft {
  return {
    document,
    name: null,
    lines: document.header.lines.map(() => null),
    paragraphs: document.paragraphs.map(() => null),
    removed: 0,
  };
}

/** The text of a part for its editor: markup, a paragraph with one text line per line, the name plain. */
export function letterLineText(draft: LetterDraft, line: LetterLine): string {
  const { header, paragraphs } = draft.document;
  if (line.type === 'name') return header.name;
  if (line.type === 'header') return runsToMarkup(header.lines[line.line]!);
  return paragraphs[line.paragraph]!.map(runsToMarkup).join('\n');
}

/** The body as plain text, for pasting into a form or an email: lines apart, paragraphs a blank line apart. */
export function letterText(document: LetterDocument): string {
  return document.paragraphs.map((lines) => lines.map(plainText).join('\n')).join('\n\n');
}

/** Parts the user edited or added. */
export function letterEditCount(draft: LetterDraft): number {
  const changed = [...draft.lines, ...draft.paragraphs].filter((change) => change !== null).length;
  return changed + (draft.name === null ? 0 : 1);
}

function parseLine(text: string): Parsed<TextRun[]> {
  const runs = markupToRuns(text);
  return runs.ok ? { ok: true, value: runs.runs } : runs;
}

function parseParagraph(text: string): Parsed<TextRun[][]> {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '');
  if (lines.length === 0) return { ok: false, message: 'The paragraph cannot be empty; delete it instead.' };
  if (lines.length > MAX_PARAGRAPH_LINES) {
    return { ok: false, message: `A paragraph holds up to ${MAX_PARAGRAPH_LINES} lines.` };
  }
  const value: TextRun[][] = [];
  for (const line of lines) {
    const runs = parseLine(line);
    if (!runs.ok) return runs;
    value.push(runs.value);
  }
  return { ok: true, value };
}

/** The name: plain text of up to 100 characters (`documentHeaderSchema`). */
function parseName(text: string): Parsed<string> {
  const value = text.replace(/\s+/g, ' ').trim();
  if (value === '') return { ok: false, message: 'The name cannot be empty.' };
  if (value.length > 100) return { ok: false, message: 'The name is longer than 100 characters.' };
  return { ok: true, value };
}

/** The change after an edit: none when the part is back to its base. */
function changeAfter<T>(value: T, current: T, change: LetterChange<T> | null): LetterChange<T> | null {
  const original = change === null ? current : change.original;
  return original !== null && same(value, original) ? null : { original };
}

/** Replaces the text of a part; a part back to its base text loses its mark. */
export function editLetterLine(draft: LetterDraft, line: LetterLine, text: string): LetterDraftEdit {
  const next = structuredClone(draft);
  const { header, paragraphs } = next.document;
  if (line.type === 'name') {
    const name = parseName(text);
    if (!name.ok) return name;
    const base = next.name ?? header.name;
    header.name = name.value;
    next.name = name.value === base ? null : base;
  } else if (line.type === 'header') {
    const runs = parseLine(text);
    if (!runs.ok) return runs;
    next.lines[line.line] = changeAfter(runs.value, header.lines[line.line]!, next.lines[line.line] ?? null);
    header.lines[line.line] = runs.value;
  } else {
    const lines = parseParagraph(text);
    if (!lines.ok) return lines;
    const index = line.paragraph;
    next.paragraphs[index] = changeAfter(lines.value, paragraphs[index]!, next.paragraphs[index] ?? null);
    paragraphs[index] = lines.value;
  }
  return { ok: true, draft: next };
}

/** Adds a header line after a header line, or a paragraph after a paragraph. */
export function insertLetterLine(draft: LetterDraft, after: LetterPart, text: string): LetterDraftEdit {
  const next = structuredClone(draft);
  const { header, paragraphs } = next.document;
  if (after.type === 'header') {
    if (header.lines.length >= MAX_HEADER_LINES)
      return { ok: false, message: `The header holds up to ${MAX_HEADER_LINES} lines.` };
    const runs = parseLine(text);
    if (!runs.ok) return runs;
    header.lines.splice(after.line + 1, 0, runs.value);
    next.lines.splice(after.line + 1, 0, { original: null });
  } else {
    if (paragraphs.length >= MAX_PARAGRAPHS) return { ok: false, message: `A letter holds up to ${MAX_PARAGRAPHS} paragraphs.` };
    const lines = parseParagraph(text);
    if (!lines.ok) return lines;
    paragraphs.splice(after.paragraph + 1, 0, lines.value);
    next.paragraphs.splice(after.paragraph + 1, 0, { original: null });
  }
  return { ok: true, draft: next };
}

/** Takes out a header line or a paragraph, but not the last paragraph; a base part counts as removed. */
export function deleteLetterLine(draft: LetterDraft, at: LetterPart): LetterDraftEdit {
  const next = structuredClone(draft);
  let change: LetterChange<unknown> | null | undefined;
  if (at.type === 'header') {
    [change] = next.lines.splice(at.line, 1);
    next.document.header.lines.splice(at.line, 1);
  } else {
    if (next.document.paragraphs.length === 1) return { ok: false, message: 'A letter keeps at least one paragraph.' };
    [change] = next.paragraphs.splice(at.paragraph, 1);
    next.document.paragraphs.splice(at.paragraph, 1);
  }
  if (change === null || change?.original != null) next.removed += 1;
  return { ok: true, draft: next };
}

/** Puts back the base version of a part the user edited. */
export function restoreLetterLine(draft: LetterDraft, line: LetterLine): LetterDraft {
  const next = structuredClone(draft);
  const missing = () => new Error('This part is not in the written letter');
  if (line.type === 'name') {
    next.document.header.name = next.name ?? next.document.header.name;
    next.name = null;
  } else if (line.type === 'header') {
    const original = next.lines[line.line]?.original;
    if (original == null) throw missing();
    next.document.header.lines[line.line] = original;
    next.lines[line.line] = null;
  } else {
    const original = next.paragraphs[line.paragraph]?.original;
    if (original == null) throw missing();
    next.document.paragraphs[line.paragraph] = original;
    next.paragraphs[line.paragraph] = null;
  }
  return next;
}
