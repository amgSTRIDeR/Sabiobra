/** What `readDocument` needs from a PDF page, independent of pdf.js. Coordinates are PDF user space. */
export interface RawItem {
  text: string;
  /** Left end of the baseline. */
  x: number;
  y: number;
  width: number;
  size: number;
  bold: boolean;
}

/** The bounding box of a filled or stroked path: rules, underlines, list markers. */
export interface RawShape {
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
}

export interface RawLink {
  url: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface RawPage {
  width: number;
  height: number;
  items: RawItem[];
  shapes: RawShape[];
  links: RawLink[];
  /** Glyphs drawn per fill colour. */
  textColors: Map<string, number>;
}

/**
 * The part of the pdf.js API used here. The caller passes the module: the legacy build in Node,
 * the regular build with a bundled worker in the extension (ADR 0003).
 */
export interface PdfJs {
  getDocument(source: { data: Uint8Array; isEvalSupported: boolean; disableFontFace: boolean; fontExtraProperties: boolean }): {
    promise: Promise<unknown>;
    destroy(): Promise<void>;
  };
  OPS: Record<string, number>;
}

interface PdfDocumentProxy {
  numPages: number;
  getPage(number: number): Promise<PdfPageProxy>;
}

interface PdfPageProxy {
  view: number[];
  getOperatorList(): Promise<{ fnArray: number[]; argsArray: unknown[] }>;
  getTextContent(): Promise<{ items: unknown[] }>;
  getAnnotations(): Promise<unknown[]>;
  commonObjs: { get(id: string): unknown };
}

type Matrix = [number, number, number, number, number, number];

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

function multiply(m: Matrix, n: Matrix): Matrix {
  // The new transform `n` applies before the current one `m`.
  return [
    n[0] * m[0] + n[1] * m[2],
    n[0] * m[1] + n[1] * m[3],
    n[2] * m[0] + n[3] * m[2],
    n[2] * m[1] + n[3] * m[3],
    n[4] * m[0] + n[5] * m[2] + m[4],
    n[4] * m[1] + n[5] * m[3] + m[5],
  ];
}

function apply(m: Matrix, x: number, y: number): [number, number] {
  return [x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]];
}

const BOLD_FONT = /bold|black|heavy|semibold|demi/i;

export async function extractPages(data: Uint8Array, pdfjs: PdfJs): Promise<RawPage[]> {
  // pdf.js may detach the buffer it is given.
  const task = pdfjs.getDocument({
    data: data.slice(),
    isEvalSupported: false,
    disableFontFace: true,
    fontExtraProperties: true,
  });
  try {
    const document = (await task.promise) as PdfDocumentProxy;
    const pages: RawPage[] = [];
    for (let number = 1; number <= document.numPages; number += 1) {
      pages.push(await extractPage(await document.getPage(number), pdfjs.OPS));
    }
    return pages;
  } finally {
    await task.destroy();
  }
}

async function extractPage(page: PdfPageProxy, OPS: Record<string, number>): Promise<RawPage> {
  const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = page.view;
  // The operator list loads the fonts, so their names are known by the time the text is read.
  const operators = await page.getOperatorList();
  const content = await page.getTextContent();

  const fontNames = new Map<string, string>();
  const fontName = (id: string): string => {
    if (!fontNames.has(id)) {
      const font = page.commonObjs.get(id) as { name?: unknown } | undefined;
      fontNames.set(id, typeof font?.name === 'string' ? font.name : '');
    }
    return fontNames.get(id) ?? '';
  };

  const items: RawItem[] = [];
  for (const raw of content.items) {
    const item = raw as { str?: unknown; transform?: unknown; width?: unknown; fontName?: unknown };
    if (typeof item.str !== 'string' || item.str === '' || !Array.isArray(item.transform)) continue;
    const [a, b, , , e, f] = item.transform as number[];
    items.push({
      text: item.str,
      x: e ?? 0,
      y: f ?? 0,
      width: typeof item.width === 'number' ? item.width : 0,
      size: Math.hypot(a ?? 0, b ?? 0),
      bold: typeof item.fontName === 'string' && BOLD_FONT.test(fontName(item.fontName)),
    });
  }

  const links: RawLink[] = [];
  for (const raw of await page.getAnnotations()) {
    const annotation = raw as { subtype?: unknown; url?: unknown; unsafeUrl?: unknown; rect?: unknown };
    const url = typeof annotation.unsafeUrl === 'string' ? annotation.unsafeUrl : annotation.url;
    if (annotation.subtype !== 'Link' || typeof url !== 'string' || !Array.isArray(annotation.rect)) continue;
    const [ax1 = 0, ay1 = 0, ax2 = 0, ay2 = 0] = annotation.rect as number[];
    links.push({ url, x1: Math.min(ax1, ax2), y1: Math.min(ay1, ay2), x2: Math.max(ax1, ax2), y2: Math.max(ay1, ay2) });
  }

  const { shapes, textColors } = readGraphics(operators, OPS);
  return { width: x1 - x0, height: y1 - y0, items, shapes, links, textColors };
}

function readGraphics(operators: { fnArray: number[]; argsArray: unknown[] }, OPS: Record<string, number>) {
  const fills = new Set([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke]);
  const strokes = new Set([OPS.stroke, OPS.closeStroke]);
  const shows = new Set([OPS.showText, OPS.showSpacedText, OPS.nextLineShowText, OPS.nextLineSetSpacingShowText]);

  const shapes: RawShape[] = [];
  const textColors = new Map<string, number>();
  let state = { ctm: IDENTITY, fill: '#000000', stroke: '#000000' };
  const stack: (typeof state)[] = [];

  operators.fnArray.forEach((fn, index) => {
    const args = operators.argsArray[index] as unknown[] | null;
    if (fn === OPS.save) stack.push(state);
    else if (fn === OPS.restore) state = stack.pop() ?? state;
    else if (fn === OPS.transform && args) state = { ...state, ctm: multiply(state.ctm, args as Matrix) };
    else if (fn === OPS.setFillRGBColor && typeof args?.[0] === 'string') state = { ...state, fill: args[0] };
    else if (fn === OPS.setStrokeRGBColor && typeof args?.[0] === 'string') state = { ...state, stroke: args[0] };
    else if (shows.has(fn)) {
      const glyphs = Array.isArray(args?.[0]) ? (args[0] as unknown[]).length : 1;
      textColors.set(state.fill, (textColors.get(state.fill) ?? 0) + glyphs);
    } else if (fn === OPS.constructPath && args) {
      const paint = args[0] as number;
      const box = args[2] as ArrayLike<number> | null;
      if (!box || box.length < 4 || !(fills.has(paint) || strokes.has(paint))) return;
      const corners = [
        apply(state.ctm, box[0]!, box[1]!),
        apply(state.ctm, box[2]!, box[3]!),
        apply(state.ctm, box[0]!, box[3]!),
        apply(state.ctm, box[2]!, box[1]!),
      ];
      const xs = corners.map(([x]) => x);
      const ys = corners.map(([, y]) => y);
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      shapes.push({
        x,
        y,
        width: Math.max(...xs) - x,
        height: Math.max(...ys) - y,
        color: fills.has(paint) ? state.fill : state.stroke,
      });
    }
  });
  return { shapes, textColors };
}
