import type { CvBlock, CvDocument, DocumentStyle, TextRun } from '@sabiobra/contracts';
import type { RawItem, RawLink, RawPage, RawShape } from './pdf-extract';
import type { Measure } from './text-layout';

/** The PDF cannot be read into the supported single-column structure; the reason is shown to the user. */
export class UnsupportedLayoutError extends Error {
  override readonly name = 'UnsupportedLayoutError';
}

export interface Line {
  page: number;
  y: number;
  size: number;
  x: number;
  end: number;
  runs: TextRun[];
  /** Runs separated from the rest by a wide gap and aligned right: dates of an entry. */
  right: TextRun[] | null;
  marker: RawShape | null;
  bold: boolean;
  /** Width of the first word, to decide whether it would have fitted on the previous line. */
  firstWordWidth: number;
  spaceWidth: number;
}

const DEFAULT_BULLET = { markerOffset: 6, markerRadius: 1.2, textOffset: 14 };

/** Builds the document structure and measures its style from the pages of a PDF. */
/** `measure` gives text widths at size 1 in fonts metric-compatible with the document's. */
export function readLayout(pages: RawPage[], measure: Measure): { document: CvDocument; style: DocumentStyle } {
  const first = pages[0];
  const lines = pages.flatMap((page, index) => buildLines(page, index, measure));
  if (!first || lines.length === 0)
    throw new UnsupportedLayoutError('The PDF has no text layer. Scanned documents are not supported.');

  const [nameLine, ...rest] = lines;
  const bodySize = mostCommon(rest.map((line) => [round(line.size), plain(line.runs).length] as const)) ?? nameLine!.size;

  checkSingleColumn(rest);

  const rules = pages.map((page) => page.shapes.filter((shape) => isRule(shape, page) && !underLink(shape, page.links)));
  const ruleBelow = (line: Line) =>
    rules[line.page]?.find((rule) => rule.y + rule.height <= line.y + 0.5 && rule.y + rule.height >= line.y - 10) ?? null;
  const isHeading = (line: Line) => {
    const text = plain(line.runs);
    return (
      line.bold &&
      line.right === null &&
      line.marker === null &&
      /\p{Lu}/u.test(text) &&
      text === text.toUpperCase() &&
      (ruleBelow(line) !== null || line.size > bodySize + 0.3)
    );
  };

  const firstHeading = rest.findIndex(isHeading);
  if (firstHeading < 0) throw new UnsupportedLayoutError('No section headings were found. Headings must be bold capitals.');
  const headerLines = rest.slice(0, firstHeading);
  const bodyLines = rest.slice(firstHeading);

  const left = Math.min(
    ...bodyLines.filter((line) => !isHeading(line)).map((line) => (line.marker ? line.x : line.x)),
    bodyLines[0]!.x,
  );
  const right = Math.max(...lines.map((line) => line.end));

  // Sections and blocks, keeping the lines of each block for measuring.
  const sections: { heading: Line; blocks: { block: CvBlock; lines: Line[] }[] }[] = [];
  for (const line of bodyLines) {
    if (isHeading(line)) {
      sections.push({ heading: line, blocks: [] });
      continue;
    }
    const section = sections.at(-1)!;
    const previous = section.blocks.at(-1);
    if (line.right) {
      section.blocks.push({ block: { kind: 'entry', title: line.runs, dates: line.right }, lines: [line] });
    } else if (line.marker) {
      section.blocks.push({ block: { kind: 'bullet', runs: line.runs }, lines: [line] });
    } else if (previous && previous.block.kind !== 'entry' && continues(previous.lines.at(-1)!, line, right)) {
      previous.block.runs = joinRuns(previous.block.runs, line.runs);
      previous.lines.push(line);
    } else {
      section.blocks.push({ block: { kind: 'paragraph', runs: line.runs }, lines: [line] });
    }
  }

  const document: CvDocument = {
    version: 1,
    header: { name: plain(nameLine!.runs), lines: headerLines.map((line) => line.runs) },
    sections: sections.map((section) => ({
      heading: plain(section.heading.runs),
      blocks: section.blocks.map(({ block }) => block),
    })),
  };

  // Vertical distances on one page only: a page break says nothing about spacing.
  const gap = (upper: Line, lower: Line) => (upper.page === lower.page ? upper.y - lower.y : null);
  const wraps: number[] = [];
  const blockGaps: number[] = [];
  const entryGaps: number[] = [];
  const beforeHeading: number[] = [];
  const afterHeading: number[] = [];
  sections.forEach((section, index) => {
    if (index > 0) {
      const previousSection = sections[index - 1]!;
      const last = previousSection.blocks.at(-1)?.lines.at(-1) ?? previousSection.heading;
      push(beforeHeading, gap(last, section.heading));
    }
    section.blocks.forEach(({ block, lines: blockLines }, blockIndex) => {
      for (const [lineIndex, line] of blockLines.slice(1).entries()) push(wraps, gap(blockLines[lineIndex]!, line));
      if (blockIndex === 0) push(afterHeading, gap(section.heading, blockLines[0]!));
      else
        push(block.kind === 'entry' ? entryGaps : blockGaps, gap(section.blocks[blockIndex - 1]!.lines.at(-1)!, blockLines[0]!));
    });
  });

  const headingRule = sections.map((section) => [section.heading, ruleBelow(section.heading)] as const).find(([, rule]) => rule);
  const marked = bodyLines.find((line) => line.marker);
  const allShapes = pages.flatMap((page) => page.shapes.filter((shape) => isRule(shape, page) && underLink(shape, page.links)));
  const textColor = mostCommon(pages.flatMap((page) => [...page.textColors])) ?? '#000000';
  const lineGap = mean(wraps) ?? round(bodySize * 1.2);
  const blockGap = mean(blockGaps) ?? lineGap;

  const style: DocumentStyle = {
    version: 1,
    page: { width: round(first.width), height: round(first.height) },
    margins: {
      top: round(first.height - nameLine!.y),
      right: round(first.width - right),
      // Not measurable on one page; never above the lowest line, so the text keeps its page count.
      bottom: round(Math.min(left, ...lines.map((line) => line.y))),
      left: round(left),
    },
    colors: {
      text: textColor,
      link: linkColor(pages, allShapes, textColor),
      rule: headingRule?.[1]?.color ?? textColor,
    },
    ...headerStyle(nameLine!, headerLines, first.width),
    afterHeader: round((headerLines.at(-1) ?? nameLine!).y - sections[0]!.heading.y),
    heading: {
      size: round(sections[0]!.heading.size),
      gapBefore: mean(beforeHeading) ?? round((headerLines.at(-1) ?? nameLine!).y - sections[0]!.heading.y),
      gapAfter: mean(afterHeading) ?? lineGap,
      rule: headingRule
        ? {
            offset: round(headingRule[0].y - (headingRule[1]!.y + headingRule[1]!.height)),
            thickness: round(headingRule[1]!.height),
          }
        : null,
    },
    body: { size: bodySize, lineGap },
    blockGap,
    entryGap: mean(entryGaps) ?? blockGap,
    bullet: marked?.marker
      ? {
          markerOffset: round(marked.marker.x + marked.marker.width / 2 - left),
          markerRadius: round(marked.marker.width / 2),
          textOffset: round(marked.x - left),
        }
      : DEFAULT_BULLET,
    link: { underline: allShapes.length > 0 },
  };
  return { document, style };
}

/** Text beside text on most lines means columns, which the single-column reader would garble. */
export function checkSingleColumn(lines: Line[]) {
  const withRight = lines.filter((line) => line.right !== null);
  if (withRight.length >= 6 && withRight.length > lines.length * 0.4) {
    throw new UnsupportedLayoutError('The PDF has text in several columns. Only single-column documents are supported.');
  }
}

/** Size and alignment of the name and of each header line, with baseline distances. */
export function headerStyle(nameLine: Line, headerLines: Line[], pageWidth: number): Pick<DocumentStyle, 'name' | 'headerLines'> {
  const centered = (line: Line) => Math.abs((line.x + line.end) / 2 - pageWidth / 2) < 3;
  return {
    name: { size: round(nameLine.size), align: centered(nameLine) ? 'center' : 'left' },
    headerLines: {
      align: headerLines[0] && !centered(headerLines[0]) ? 'left' : 'center',
      lines: headerLines.map((line, index) => ({
        size: round(line.size),
        gap: round((index === 0 ? nameLine : headerLines[index - 1]!).y - line.y),
      })),
    },
  };
}

/** The colour of link underlines; without them, the other colour text is drawn in, when there are links. */
export function linkColor(pages: RawPage[], underlines: RawShape[], textColor: string): string {
  if (underlines[0]) return underlines[0].color;
  if (!pages.some((page) => page.links.length > 0)) return textColor;
  const others = pages.flatMap((page) => [...page.textColors].filter(([value]) => value !== textColor));
  return mostCommon(others) ?? textColor;
}

export function buildLines(page: RawPage, pageIndex: number, measure: Measure): Line[] {
  const items = [...page.items].sort((a, b) => b.y - a.y || a.x - b.x);
  const groups: RawItem[][] = [];
  for (const item of items) {
    const group = groups.at(-1);
    if (group && Math.abs(group[0]!.y - item.y) < Math.max(1.5, item.size * 0.25)) group.push(item);
    else groups.push([item]);
  }
  const markers = page.shapes.filter(
    (shape) => shape.width >= 0.5 && shape.width <= 8 && Math.abs(shape.width - shape.height) < 1.5,
  );

  return groups.map((all) => {
    // pdf.js fills a wide gap with one whitespace item; the gap is what matters here.
    const group = all.filter((item) => item.text.trim() !== '' || item.width < item.size).sort((a, b) => a.x - b.x);
    const size = Math.max(...group.map((item) => item.size));
    // A gap wider than three ems splits off a right-aligned part.
    let split = -1;
    group.forEach((item, index) => {
      const previous = group[index - 1];
      if (previous && item.x - (previous.x + previous.width) > size * 3) split = index;
    });
    const leftItems = split < 0 ? group : group.slice(0, split);
    const rightItems = split < 0 ? null : group.slice(split);
    const x = leftItems[0]!.x;
    const y = group[0]!.y;
    const last = group.at(-1)!;
    const marker =
      markers.find(
        (shape) => shape.x + shape.width < x && x - shape.x < 30 && shape.y >= y - 1 && shape.y + shape.height <= y + size,
      ) ?? null;
    const runs = toRuns(leftItems, page.links, measure);
    const firstItem = leftItems[0]!;
    const firstWord = firstItem.text.match(/^\S+/)?.[0] ?? firstItem.text;
    const firstWidth = measure(firstItem.text, firstItem.bold) * firstItem.size;
    const scale = firstWidth > 0 ? firstItem.width / firstWidth : 1;
    return {
      page: pageIndex,
      y,
      size,
      x,
      end: last.x + last.width,
      runs,
      right: rightItems ? toRuns(rightItems, page.links, measure) : null,
      marker,
      bold: leftItems.every((item) => item.bold || item.text.trim() === ''),
      firstWordWidth: measure(firstWord, firstItem.bold) * firstItem.size * scale,
      spaceWidth: measure(' ', false) * size,
    };
  });
}

function toRuns(items: RawItem[], links: RawLink[], measure: Measure): TextRun[] {
  const runs: TextRun[] = [];
  items.forEach((item, index) => {
    const previous = items[index - 1];
    // Text drawn apart without a space character still reads as two words.
    if (
      previous &&
      item.x - (previous.x + previous.width) > item.size * 0.2 &&
      !/\s$/.test(previous.text) &&
      !/^\s/.test(item.text)
    ) {
      appendRun(runs, { text: ' ', ...(item.bold ? { bold: true } : {}) });
    }
    for (const piece of splitAtLinks(item, links, measure)) {
      appendRun(runs, { text: piece.text, ...(item.bold ? { bold: true } : {}), ...(piece.link ? { link: piece.link } : {}) });
    }
  });
  return normalizeRuns(runs);
}

/**
 * The canonical form of a line: spaces at a change of weight or link belong to the run after it,
 * unless that run is a link, which never starts or ends with a space; no space at the line ends.
 * PDF producers place these spaces differently, and they do not change the content.
 */
export function normalizeRuns(runs: readonly TextRun[]): TextRun[] {
  const result = runs.map((run) => ({ ...run }));
  for (let index = 0; index < result.length - 1; index += 1) {
    const run = result[index]!;
    const next = result[index + 1]!;
    const trailing = run.text.match(/\s+$/)?.[0] ?? '';
    if (trailing && !next.link && !run.link) {
      run.text = run.text.slice(0, -trailing.length);
      next.text = trailing + next.text;
    }
    const leading = next.text.match(/^\s+/)?.[0] ?? '';
    if (leading && next.link && !run.link) {
      next.text = next.text.slice(leading.length);
      run.text += leading;
    }
  }
  const first = result[0];
  if (first) first.text = first.text.trimStart();
  const last = result.at(-1);
  if (last) last.text = last.text.trimEnd();
  const merged: TextRun[] = [];
  for (const run of result) if (run.text !== '') appendRun(merged, run);
  return merged;
}

/**
 * Cuts an item where a link starts and ends. pdf.js joins text drawn in one font even when only
 * part of it is a link, so the cut is found from glyph widths, preferring word boundaries.
 */
function splitAtLinks(item: RawItem, links: RawLink[], measure: Measure): { text: string; link?: string }[] {
  const end = item.x + item.width;
  const overlapping = links
    .filter((link) => link.x1 < end - 0.5 && link.x2 > item.x + 0.5 && item.y >= link.y1 - 1 && item.y <= link.y2)
    .sort((a, b) => a.x1 - b.x1);
  if (overlapping.length === 0) return [{ text: item.text }];

  const total = measure(item.text, item.bold);
  const scale = total > 0 ? item.width / total : 0;
  const xAt = (index: number) => item.x + measure(item.text.slice(0, index), item.bold) * scale;
  const cutAt = (x: number, from: number) => {
    let best = from;
    let bestScore = Number.POSITIVE_INFINITY;
    for (let index = from; index <= item.text.length; index += 1) {
      const boundary =
        index === 0 || index === item.text.length || /\s/.test(item.text[index - 1]!) !== /\s/.test(item.text[index]!);
      const score = Math.abs(xAt(index) - x) + (boundary ? 0 : item.size * 0.15);
      if (score < bestScore) {
        best = index;
        bestScore = score;
      }
    }
    return best;
  };

  const pieces: { text: string; link?: string }[] = [];
  let position = 0;
  for (const link of overlapping) {
    const start = link.x1 <= item.x + 0.5 ? position : cutAt(link.x1, position);
    const stop = link.x2 >= end - 0.5 ? item.text.length : cutAt(link.x2, start);
    if (start > position) pieces.push({ text: item.text.slice(position, start) });
    if (stop > start) pieces.push({ text: item.text.slice(start, stop), link: link.url });
    position = Math.max(position, stop);
  }
  if (position < item.text.length) pieces.push({ text: item.text.slice(position) });
  return pieces;
}

function appendRun(runs: TextRun[], run: TextRun) {
  const last = runs.at(-1);
  if (last && last.bold === run.bold && last.link === run.link) last.text += run.text;
  else runs.push({ ...run });
}

export function joinRuns(head: TextRun[], tail: TextRun[]): TextRun[] {
  const joined = head.map((run) => ({ ...run }));
  const last = joined.at(-1);
  // A browser also breaks after a hyphen inside a word ("LLM-" / "powered").
  const hyphenated = last !== undefined && /[\p{L}\p{N}]-$/u.test(last.text);
  for (const [index, run] of tail.entries())
    appendRun(joined, index === 0 && !hyphenated ? { ...run, text: ` ${run.text}` } : run);
  return joined;
}

/** The line continues the block above when its first word would not have fitted there. */
export function continues(previous: Line, line: Line, right: number): boolean {
  // A small tolerance only: a larger one turns real wraps of long words into hard breaks.
  return previous.end + line.spaceWidth + line.firstWordWidth > right + 0.2;
}

export function isRule(shape: RawShape, page: RawPage): boolean {
  return shape.height <= 3 && shape.width >= 20 && shape.width < page.width;
}

export function underLink(shape: RawShape, links: RawLink[]): boolean {
  return links.some(
    (link) => shape.x >= link.x1 - 1 && shape.x + shape.width <= link.x2 + 1 && shape.y >= link.y1 - 2 && shape.y <= link.y2,
  );
}

export function plain(runs: TextRun[]): string {
  return runs.map((run) => run.text).join('');
}

export function push(values: number[], value: number | null) {
  if (value !== null) values.push(value);
}

/**
 * The mean, not the median: browsers round line positions to device pixels, so the distances
 * alternate (12, 11.25, 12 …) and only their mean keeps the page length.
 */
export function mean(values: number[]): number | undefined {
  if (values.length === 0) return undefined;
  return round(values.reduce((sum, value) => sum + value, 0) / values.length);
}

export function mostCommon<T>(weighted: Iterable<readonly [T, number]>): T | undefined {
  const totals = new Map<T, number>();
  for (const [value, weight] of weighted) totals.set(value, (totals.get(value) ?? 0) + weight);
  return [...totals].sort((a, b) => b[1] - a[1])[0]?.[0];
}

export function round(value: number): number {
  return Math.round(value * 100) / 100;
}
