import type { CvDocument, DocumentStyle, LetterDocument, LetterStyle } from '@sabiobra/contracts';
import { PdfWriter, type Fonts } from './pdf-writer';
import { wrapRuns } from './text-layout';

export type { Fonts } from './pdf-writer';

/** Renders a document in its measured style as a new PDF with selectable, extractable text. */
export async function renderDocument(document: CvDocument, style: DocumentStyle, fonts: Fonts): Promise<Uint8Array> {
  const writer = await PdfWriter.create(style, fonts);
  const { left, right } = writer;
  writer.drawHeader(document.header);

  document.sections.forEach((section, sectionIndex) => {
    writer.advance(sectionIndex === 0 ? style.afterHeader : style.heading.gapBefore);
    writer.page.drawText(section.heading, {
      x: left,
      y: writer.y,
      size: style.heading.size,
      font: writer.bold,
      color: writer.textColor,
    });
    if (style.heading.rule) writer.drawRule(style.heading.rule.offset, style.heading.rule.thickness);

    section.blocks.forEach((block, blockIndex) => {
      writer.advance(blockIndex === 0 ? style.heading.gapAfter : block.kind === 'entry' ? style.entryGap : style.blockGap);
      const size = style.body.size;
      if (block.kind === 'paragraph') {
        writer.drawWrapped(block.runs, left, right - left, size, 'left');
      } else if (block.kind === 'bullet') {
        const textX = left + style.bullet.textOffset;
        let marked = false;
        writer.drawWrapped(block.runs, textX, right - textX, size, 'left', () => {
          if (marked) return;
          marked = true;
          writer.page.drawCircle({
            x: left + style.bullet.markerOffset,
            y: writer.y + size * 0.32,
            size: style.bullet.markerRadius,
            color: writer.textColor,
          });
        });
      } else {
        const dates = wrapRuns(block.dates, right - left, writer.measureAt(size))[0] ?? [];
        const datesWidth = dates.reduce((sum, segment) => sum + segment.width, 0);
        let first = true;
        writer.drawWrapped(block.title, left, right - left - datesWidth - size * 3, size, 'left', () => {
          if (!first) return;
          first = false;
          writer.drawSegments(dates, right - datesWidth, size);
        });
      }
    });
  });

  return writer.save();
}

/** Renders a cover letter: the header, an optional rule under it, then the paragraphs. */
export async function renderLetter(document: LetterDocument, style: LetterStyle, fonts: Fonts): Promise<Uint8Array> {
  const writer = await PdfWriter.create(style, fonts);
  writer.drawHeader(document.header);
  if (style.headerRule) writer.drawRule(style.headerRule.offset, style.headerRule.thickness);

  document.paragraphs.forEach((lines, index) => {
    writer.advance(index === 0 ? style.afterHeader : style.paragraphGap);
    lines.forEach((runs, lineIndex) => {
      if (lineIndex > 0) writer.advance(style.body.lineGap);
      writer.drawWrapped(runs, writer.left, writer.right - writer.left, style.body.size, 'left');
    });
  });

  return writer.save();
}
