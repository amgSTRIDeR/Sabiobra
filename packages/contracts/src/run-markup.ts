import { runsSchema, type TextRun } from './cv-document';

/**
 * One line of a document as the user edits it in the side panel: `**bold**` and `[text](address)`
 * links, as Markdown writes them, so the weight and links of the line survive the edit.
 */

const TOKEN = /\*\*|\[([^\]]+)\]\(([^)\s]*)\)/g;
const LINK = /^(https?:|mailto:|tel:)/i;

export type MarkupResult = { ok: true; runs: TextRun[] } | { ok: false; message: string };

export function runsToMarkup(runs: readonly TextRun[]): string {
  return runs.map(runMarkup).join('');
}

function runMarkup(run: TextRun): string {
  // Spaces stay outside the markers, as Markdown expects: "**Go:** APIs", not "**Go: **APIs".
  const [, before = '', core = '', after = ''] = /^(\s*)(.*?)(\s*)$/s.exec(run.text) ?? [];
  if (core === '') return run.text;
  let text = core;
  if (run.link) text = `[${text}](${run.link})`;
  if (run.bold) text = `**${text}**`;
  return `${before}${text}${after}`;
}

/** Reads an edited line back into runs; line breaks become spaces, as a line is one paragraph. */
export function markupToRuns(text: string): MarkupResult {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized === '') return { ok: false, message: 'The line is empty. Use Delete to remove it.' };

  const runs: TextRun[] = [];
  let bold = false;
  let position = 0;
  const push = (piece: string, link?: string) => {
    if (piece === '') return;
    const last = runs.at(-1);
    if (last && !link && !last.link && Boolean(last.bold) === bold) last.text += piece;
    else runs.push({ text: piece, ...(bold ? { bold: true } : {}), ...(link ? { link } : {}) });
  };
  for (const match of normalized.matchAll(TOKEN)) {
    push(normalized.slice(position, match.index));
    position = match.index + match[0].length;
    if (match[0] === '**') {
      bold = !bold;
      continue;
    }
    const [, label = '', address = ''] = match;
    if (!LINK.test(address)) return { ok: false, message: 'A link must start with https://, http://, mailto: or tel:.' };
    push(label, address);
  }
  push(normalized.slice(position));
  if (bold) return { ok: false, message: 'A ** has no closing **.' };
  if (runs.length === 0) return { ok: false, message: 'The line is empty. Use Delete to remove it.' };
  if (!runsSchema.safeParse(runs).success) return { ok: false, message: 'The line is too long.' };
  return { ok: true, runs };
}
