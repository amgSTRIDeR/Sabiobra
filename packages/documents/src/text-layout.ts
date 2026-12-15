import type { TextRun } from '@sabiobra/contracts';

export interface Measure {
  (text: string, bold: boolean): number;
}

/** A piece of one laid-out line, in one weight and with at most one link. */
export interface Segment {
  text: string;
  bold: boolean;
  link?: string;
  width: number;
}

/**
 * Breaks runs into lines no wider than `width`, at spaces, like a browser does. A word longer
 * than a line is put on its own line and allowed to overflow rather than cut.
 */
export function wrapRuns(runs: readonly TextRun[], width: number, measure: Measure): Segment[][] {
  // Words keep their trailing spaces; a line break drops the spaces at its end. A hyphen inside
  // a word ends a token too, since browsers break there ("LLM-" / "powered").
  const tokens = runs.flatMap((run) =>
    (run.text.match(/\S+?-(?=[\p{L}\p{N}])|\S+\s*|\s+/gu) ?? []).map((text) => ({
      text,
      bold: run.bold === true,
      link: run.link,
    })),
  );
  const lines: Segment[][] = [];
  let line: Segment[] = [];
  let lineWidth = 0;

  const push = (token: (typeof tokens)[number], text: string) => {
    const last = line.at(-1);
    if (last && last.bold === token.bold && last.link === token.link) {
      last.text += text;
      last.width = measure(last.text, last.bold);
    } else {
      line.push({ text, bold: token.bold, ...(token.link ? { link: token.link } : {}), width: measure(text, token.bold) });
    }
    lineWidth = line.reduce((sum, segment) => sum + segment.width, 0);
  };

  for (const token of tokens) {
    const word = token.text.trimEnd();
    const wordWidth = measure(word, token.bold);
    if (line.length > 0 && lineWidth + wordWidth > width + 0.01 && word !== '') {
      lines.push(trimLineEnd(line, measure));
      line = [];
      lineWidth = 0;
    }
    if (line.length === 0 && word === '') continue;
    push(token, token.text);
  }
  if (line.length > 0) lines.push(trimLineEnd(line, measure));
  return lines;
}

function trimLineEnd(line: Segment[], measure: Measure): Segment[] {
  const last = line.at(-1);
  if (last) {
    last.text = last.text.trimEnd();
    last.width = measure(last.text, last.bold);
    if (last.text === '') line.pop();
  }
  return line;
}
