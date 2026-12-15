import fontkit from '@pdf-lib/fontkit';
import type { CvDocument, DocumentStyle, TextRun } from '@sabiobra/contracts';
import { PDFDocument, PDFString, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { wrapRuns, type Segment } from './text-layout';

/** TrueType bytes of the bundled font family (Liberation Sans, ADR 0003). */
export interface Fonts {
  regular: Uint8Array;
  bold: Uint8Array;
}

const UNDERLINE_DROP = 1.6;
const UNDERLINE_THICKNESS = 0.6;

function color(hex: string) {
  const value = Number.parseInt(hex.slice(1), 16);
  return rgb(((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255);
}

/** Renders a document in its measured style as a new PDF with selectable, extractable text. */
export async function renderDocument(document: CvDocument, style: DocumentStyle, fonts: Fonts): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const regular = await pdf.embedFont(fonts.regular, { subset: true });
  const bold = await pdf.embedFont(fonts.bold, { subset: true });
  const fontOf = (isBold: boolean): PDFFont => (isBold ? bold : regular);

  const left = style.margins.left;
  const right = style.page.width - style.margins.right;
  const textColor = color(style.colors.text);
  const linkColor = color(style.colors.link);

  let page = pdf.addPage([style.page.width, style.page.height]);
  let y = style.page.height - style.margins.top;

  /** Moves down by `gap`; starts a new page when the next baseline would fall below the margin. */
  const advance = (gap: number) => {
    y -= gap;
    if (y < style.margins.bottom) {
      page = pdf.addPage([style.page.width, style.page.height]);
      y = style.page.height - style.margins.top;
    }
  };

  const drawSegments = (segments: Segment[], x: number, size: number) => {
    let cursor = x;
    for (const segment of segments) {
      page.drawText(segment.text, { x: cursor, y, size, font: fontOf(segment.bold), color: segment.link ? linkColor : textColor });
      if (segment.link) {
        if (style.link.underline) {
          page.drawRectangle({ x: cursor, y: y - UNDERLINE_DROP, width: segment.width, height: UNDERLINE_THICKNESS, color: linkColor });
        }
        addLink(pdf, page, [cursor, y - size * 0.25, cursor + segment.width, y + size * 0.9], segment.link);
      }
      cursor += segment.width;
    }
  };

  const measureAt = (size: number) => (text: string, isBold: boolean) => fontOf(isBold).widthOfTextAtSize(text, size);

  /** Draws runs as wrapped lines; the first line at the current baseline. */
  const drawWrapped = (runs: readonly TextRun[], x: number, width: number, size: number, align: 'left' | 'center', onLine?: () => void) => {
    wrapRuns(runs, width, measureAt(size)).forEach((segments, index) => {
      if (index > 0) advance(style.body.lineGap);
      const lineWidth = segments.reduce((sum, segment) => sum + segment.width, 0);
      onLine?.();
      drawSegments(segments, align === 'center' ? (style.page.width - lineWidth) / 2 : x, size);
    });
  };

  // Header: the name baseline sits at the top margin.
  const nameWidth = bold.widthOfTextAtSize(document.header.name, style.name.size);
  page.drawText(document.header.name, {
    x: style.name.align === 'center' ? (style.page.width - nameWidth) / 2 : left,
    y,
    size: style.name.size,
    font: bold,
    color: textColor,
  });
  document.header.lines.forEach((runs, index) => {
    const line = style.headerLines.lines[index] ?? style.headerLines.lines.at(-1) ?? { size: style.body.size, gap: style.body.lineGap };
    advance(line.gap);
    drawWrapped(runs, left, right - left, line.size, style.headerLines.align);
  });

  document.sections.forEach((section, sectionIndex) => {
    advance(sectionIndex === 0 ? style.afterHeader : style.heading.gapBefore);
    page.drawText(section.heading, { x: left, y, size: style.heading.size, font: bold, color: textColor });
    if (style.heading.rule) {
      const { offset, thickness } = style.heading.rule;
      page.drawRectangle({ x: left, y: y - offset - thickness, width: right - left, height: thickness, color: color(style.colors.rule) });
    }

    section.blocks.forEach((block, blockIndex) => {
      advance(blockIndex === 0 ? style.heading.gapAfter : block.kind === 'entry' ? style.entryGap : style.blockGap);
      const size = style.body.size;
      if (block.kind === 'paragraph') {
        drawWrapped(block.runs, left, right - left, size, 'left');
      } else if (block.kind === 'bullet') {
        const textX = left + style.bullet.textOffset;
        let marked = false;
        drawWrapped(block.runs, textX, right - textX, size, 'left', () => {
          if (marked) return;
          marked = true;
          page.drawCircle({ x: left + style.bullet.markerOffset, y: y + size * 0.32, size: style.bullet.markerRadius, color: textColor });
        });
      } else {
        const measure = measureAt(size);
        const dates = wrapRuns(block.dates, right - left, measure)[0] ?? [];
        const datesWidth = dates.reduce((sum, segment) => sum + segment.width, 0);
        let first = true;
        drawWrapped(block.title, left, right - left - datesWidth - size * 3, size, 'left', () => {
          if (!first) return;
          first = false;
          drawSegments(dates, right - datesWidth, size);
        });
      }
    });
  });

  return pdf.save();
}

function addLink(pdf: PDFDocument, page: PDFPage, rect: [number, number, number, number], url: string) {
  const annotation = pdf.context.register(
    pdf.context.obj({
      Type: 'Annot',
      Subtype: 'Link',
      Rect: rect,
      Border: [0, 0, 0],
      A: { Type: 'Action', S: 'URI', URI: PDFString.of(url) },
    }),
  );
  page.node.addAnnot(annotation);
}
