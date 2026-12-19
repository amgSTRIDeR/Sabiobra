import type { CvDocument, LibraryFile } from '@sabiobra/contracts';

type Runs = { text: string }[];
const plain = (runs: Runs) => runs.map((run) => run.text).join('');

function headerLines(header: CvDocument['header']): string[] {
  return [header.name, ...header.lines.map(plain)];
}

/**
 * A library file as plain text, a line per line of the document, for the model to read facts from:
 * the header, then each section's heading and blocks (an entry with its dates, a bullet with a dash),
 * or the letter's paragraphs; a text file as it is.
 */
export function libraryFileText(file: LibraryFile): string {
  if (file.kind === 'text') return file.text;
  if (file.kind === 'letter') {
    const paragraphs = file.document.paragraphs.map((lines) => lines.map(plain).join('\n'));
    return [headerLines(file.document.header).join('\n'), ...paragraphs].join('\n\n');
  }
  const sections = file.document.sections.map((section) =>
    [
      section.heading,
      ...section.blocks.map((block) =>
        block.kind === 'entry'
          ? [plain(block.title), ...(block.dates.length > 0 ? [plain(block.dates)] : [])].join(' · ')
          : block.kind === 'bullet'
            ? `- ${plain(block.runs)}`
            : plain(block.runs),
      ),
    ].join('\n'),
  );
  return [headerLines(file.document.header).join('\n'), ...sections].join('\n\n');
}
