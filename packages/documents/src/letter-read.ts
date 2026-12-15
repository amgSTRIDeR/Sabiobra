import type { LetterDocument, LetterStyle, TextRun } from '@sabiobra/contracts';
import {
  buildLines,
  checkSingleColumn,
  continues,
  headerStyle,
  isRule,
  joinRuns,
  linkColor,
  mean,
  mostCommon,
  plain,
  push,
  round,
  underLink,
  UnsupportedLayoutError,
  type Line,
} from './layout-read';
import type { RawPage } from './pdf-extract';
import type { Measure } from './text-layout';

const MAX_HEADER_LINES = 6;
/** A distance this much wider than the line spacing starts a new paragraph. */
const PARAGRAPH_FACTOR = 1.25;

/**
 * Builds a cover letter and measures its style: the name and header lines down to the rule under
 * the header (or, without one, the widest gap below the name), then paragraphs.
 */
export function readLetterLayout(pages: RawPage[], measure: Measure): { document: LetterDocument; style: LetterStyle } {
  const first = pages[0];
  const lines = pages.flatMap((page, index) => buildLines(page, index, measure));
  if (!first || lines.length === 0)
    throw new UnsupportedLayoutError('The PDF has no text layer. Scanned documents are not supported.');
  const [nameLine, ...rest] = lines as [Line, ...Line[]];
  checkSingleColumn(rest);

  const rules = first.shapes.filter((shape) => isRule(shape, first) && !underLink(shape, first.links));
  // The rule under the header: the first one below the name with text under it.
  const headerRule = rules
    .filter((rule) => rule.y < nameLine.y && rest.some((line) => line.page === 0 && line.y < rule.y))
    .sort((a, b) => b.y - a.y)[0];
  const headerCount = headerRule
    ? rest.filter((line) => line.page === 0 && line.y > headerRule.y).length
    : widestGapIndex([nameLine, ...rest.slice(0, MAX_HEADER_LINES + 1)]);
  if (headerCount > MAX_HEADER_LINES) throw new UnsupportedLayoutError('The letter header has more than six lines.');
  const headerLines = rest.slice(0, headerCount);
  const bodyLines = rest.slice(headerCount);
  if (bodyLines.length === 0) throw new UnsupportedLayoutError('The letter has no text below its header.');
  const lastHeader = headerLines.at(-1) ?? nameLine;

  const gap = (upper: Line, lower: Line) => (upper.page === lower.page ? upper.y - lower.y : null);
  const bodyGaps = bodyLines.slice(1).flatMap((line, index) => gap(bodyLines[index]!, line) ?? []);
  const breakAbove = Math.min(...bodyGaps) * PARAGRAPH_FACTOR;

  const left = Math.min(...bodyLines.map((line) => line.x));
  const right = rightEdge(first.width, left, lines, headerRule);

  // Paragraphs of hard lines; a line that would not have fitted above wraps from it.
  const paragraphs: { lines: { runs: TextRun[]; last: Line }[] }[] = [];
  const lineGaps: number[] = [];
  const paragraphGaps: number[] = [];
  bodyLines.forEach((line, index) => {
    const previous = bodyLines[index - 1];
    const distance = previous ? gap(previous, line) : null;
    const paragraph = paragraphs.at(-1);
    const hardLine = paragraph?.lines.at(-1);
    if (!paragraph || !hardLine || (distance !== null && distance > breakAbove)) {
      push(paragraphGaps, paragraph ? distance : null);
      paragraphs.push({ lines: [{ runs: line.runs, last: line }] });
      return;
    }
    push(lineGaps, distance);
    if (continues(hardLine.last, line, right)) {
      hardLine.runs = joinRuns(hardLine.runs, line.runs);
      hardLine.last = line;
    } else {
      paragraph.lines.push({ runs: line.runs, last: line });
    }
  });

  const document: LetterDocument = {
    version: 1,
    header: { name: plain(nameLine.runs), lines: headerLines.map((line) => line.runs) },
    paragraphs: paragraphs.map((paragraph) => paragraph.lines.map((hardLine) => hardLine.runs)),
  };

  const bodySize = mostCommon(bodyLines.map((line) => [round(line.size), plain(line.runs).length] as const)) ?? nameLine.size;
  const lineGap = mean(lineGaps) ?? round(bodySize * 1.2);
  const textColor = mostCommon(pages.flatMap((page) => [...page.textColors])) ?? '#000000';
  const underlines = pages.flatMap((page) => page.shapes.filter((shape) => isRule(shape, page) && underLink(shape, page.links)));

  const style: LetterStyle = {
    version: 1,
    page: { width: round(first.width), height: round(first.height) },
    margins: {
      top: round(first.height - nameLine.y),
      right: round(first.width - right),
      // Not measurable on one page; never above the lowest line, so the text keeps its page count.
      bottom: round(Math.min(left, ...lines.map((line) => line.y))),
      left: round(left),
    },
    colors: { text: textColor, link: linkColor(pages, underlines, textColor), rule: headerRule?.color ?? textColor },
    ...headerStyle(nameLine, headerLines, first.width),
    headerRule: headerRule
      ? { offset: round(lastHeader.y - (headerRule.y + headerRule.height)), thickness: round(headerRule.height) }
      : null,
    afterHeader: round(lastHeader.y - bodyLines[0]!.y),
    body: { size: bodySize, lineGap },
    paragraphGap: mean(paragraphGaps) ?? lineGap,
    link: { underline: underlines.length > 0 },
  };
  return { document, style };
}

/** How many lines after the first come before the widest gap among them. */
function widestGapIndex(lines: Line[]): number {
  let widest = 0;
  let index = lines.length - 1;
  lines.slice(1).forEach((line, position) => {
    const above = lines[position]!;
    if (line.page === above.page && above.y - line.y > widest + 0.5) {
      widest = above.y - line.y;
      index = position;
    }
  });
  return index;
}

/**
 * Prose has no right-aligned text to measure the right margin from. A full-width header rule gives
 * it; otherwise a right margin equal to the left one, unless some text reaches beyond it.
 */
function rightEdge(pageWidth: number, left: number, lines: Line[], rule: { x: number; width: number } | undefined): number {
  if (rule) return rule.x + rule.width;
  const widest = Math.max(...lines.map((line) => line.end));
  const symmetric = pageWidth - left;
  return symmetric >= widest - 0.5 ? symmetric : widest;
}
