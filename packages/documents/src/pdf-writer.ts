import fontkit from '@pdf-lib/fontkit';
import type { CvDocument, DocumentStyle, TextRun } from '@sabiobra/contracts';
import { PDFDocument, PDFString, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { wrapRuns, type Segment } from './text-layout';

/** TrueType bytes of the bundled font family (Liberation Sans, ADR 0003). */
export interface Fonts {
  regular: Uint8Array;
  bold: Uint8Array;
}

/** The style a CV and a letter share: page, header, body line spacing and links. */
export type PageStyle = Pick<DocumentStyle, 'page' | 'margins' | 'colors' | 'name' | 'headerLines' | 'link'> & {
  body: { size: number; lineGap: number };
};

const UNDERLINE_DROP = 1.6;
const UNDERLINE_THICKNESS = 0.6;

export function color(hex: string) {
  const value = Number.parseInt(hex.slice(1), 16);
  return rgb(((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255);
}

/** Writes text top to bottom, starting a new page when the next baseline falls below the margin. */
export class PdfWriter {
  page: PDFPage;
  y: number;
  readonly left: number;
  readonly right: number;

  private constructor(
    private readonly pdf: PDFDocument,
    readonly regular: PDFFont,
    readonly bold: PDFFont,
    readonly style: PageStyle,
  ) {
    this.left = style.margins.left;
    this.right = style.page.width - style.margins.right;
    this.page = pdf.addPage([style.page.width, style.page.height]);
    this.y = style.page.height - style.margins.top;
  }

  static async create(style: PageStyle, fonts: Fonts): Promise<PdfWriter> {
    const pdf = await PDFDocument.create();
    pdf.registerFontkit(fontkit);
    const regular = await pdf.embedFont(fonts.regular, { subset: true });
    const bold = await pdf.embedFont(fonts.bold, { subset: true });
    return new PdfWriter(pdf, regular, bold, style);
  }

  get textColor() {
    return color(this.style.colors.text);
  }

  fontOf(isBold: boolean): PDFFont {
    return isBold ? this.bold : this.regular;
  }

  /** Moves down by `gap`; starts a new page when the next baseline would fall below the margin. */
  advance(gap: number) {
    this.y -= gap;
    if (this.y < this.style.margins.bottom) {
      this.page = this.pdf.addPage([this.style.page.width, this.style.page.height]);
      this.y = this.style.page.height - this.style.margins.top;
    }
  }

  measureAt(size: number) {
    return (text: string, isBold: boolean) => this.fontOf(isBold).widthOfTextAtSize(text, size);
  }

  drawSegments(segments: Segment[], x: number, size: number) {
    const linkColor = color(this.style.colors.link);
    let cursor = x;
    for (const segment of segments) {
      this.page.drawText(segment.text, {
        x: cursor,
        y: this.y,
        size,
        font: this.fontOf(segment.bold),
        color: segment.link ? linkColor : this.textColor,
      });
      if (segment.link) {
        if (this.style.link.underline) {
          this.page.drawRectangle({
            x: cursor,
            y: this.y - UNDERLINE_DROP,
            width: segment.width,
            height: UNDERLINE_THICKNESS,
            color: linkColor,
          });
        }
        this.addLink([cursor, this.y - size * 0.25, cursor + segment.width, this.y + size * 0.9], segment.link);
      }
      cursor += segment.width;
    }
  }

  /** Draws runs as wrapped lines; the first line at the current baseline. */
  drawWrapped(runs: readonly TextRun[], x: number, width: number, size: number, align: 'left' | 'center', onLine?: () => void) {
    wrapRuns(runs, width, this.measureAt(size)).forEach((segments, index) => {
      if (index > 0) this.advance(this.style.body.lineGap);
      const lineWidth = segments.reduce((sum, segment) => sum + segment.width, 0);
      onLine?.();
      this.drawSegments(segments, align === 'center' ? (this.style.page.width - lineWidth) / 2 : x, size);
    });
  }

  /** The name at the top margin, then the header lines below it. */
  drawHeader(header: CvDocument['header']) {
    const { name, headerLines, body } = this.style;
    const nameWidth = this.bold.widthOfTextAtSize(header.name, name.size);
    this.page.drawText(header.name, {
      x: name.align === 'center' ? (this.style.page.width - nameWidth) / 2 : this.left,
      y: this.y,
      size: name.size,
      font: this.bold,
      color: this.textColor,
    });
    header.lines.forEach((runs, index) => {
      const line = headerLines.lines[index] ?? headerLines.lines.at(-1) ?? { size: body.size, gap: body.lineGap };
      this.advance(line.gap);
      this.drawWrapped(runs, this.left, this.right - this.left, line.size, headerLines.align);
    });
  }

  /** A full-width rule whose top is `offset` below the current baseline. */
  drawRule(offset: number, thickness: number) {
    this.page.drawRectangle({
      x: this.left,
      y: this.y - offset - thickness,
      width: this.right - this.left,
      height: thickness,
      color: color(this.style.colors.rule),
    });
  }

  save(): Promise<Uint8Array> {
    return this.pdf.save();
  }

  private addLink(rect: [number, number, number, number], url: string) {
    const annotation = this.pdf.context.register(
      this.pdf.context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: rect,
        Border: [0, 0, 0],
        A: { Type: 'Action', S: 'URI', URI: PDFString.of(url) },
      }),
    );
    this.page.node.addAnnot(annotation);
  }
}
