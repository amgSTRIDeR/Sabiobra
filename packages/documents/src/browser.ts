// The extension entry: the regular pdf.js build with its worker bundled as an extension file, and
// the fonts loaded from extension files. Vite resolves the `?url` imports (ADR 0003).
import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import boldUrl from '../fonts/LiberationSans-Bold.ttf?url';
import regularUrl from '../fonts/LiberationSans-Regular.ttf?url';
import type { PdfJs } from './pdf-extract';
import type { Fonts } from './render';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export const browserPdfJs: PdfJs = pdfjs;

let fonts: Promise<Fonts> | undefined;

/** The bundled fonts, fetched once from the extension's own files. */
export function loadFonts(): Promise<Fonts> {
  fonts ??= Promise.all([fetchBytes(regularUrl), fetchBytes(boldUrl)]).then(([regular, bold]) => ({ regular, bold }));
  return fonts;
}

async function fetchBytes(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Bundled font is missing: ${url}`);
  return new Uint8Array(await response.arrayBuffer());
}
