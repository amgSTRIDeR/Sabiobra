import { SchemaInvalidError, type CvBlock, type CvDocument, type TextRun } from '@sabiobra/contracts';

/**
 * Sections whose content is fixed facts (ADR 0003): shown to the model for context, never editable.
 * Professional training is not among them: the instructions may add courses there.
 */
const FIXED_SECTION = /EDUCATION|CERTIFICAT|LANGUAGE/i;

export const HEADLINE_ID = 'headline';

/** Where an ID points in the base CV. */
export type ViewRef =
  | { type: 'section'; section: number }
  | { type: 'entry'; section: number; block: number }
  | { type: 'block'; section: number; block: number };

export interface CvView {
  /** The CV as the model reads it; about 40% shorter than the JSON document. */
  text: string;
  refs: Map<string, ViewRef>;
  /** Link IDs (`L1`) to their addresses: the model never sees or writes an address. */
  links: Map<string, string>;
  /** Whether the first header line is a headline the model may replace. */
  headline: boolean;
}

/** How the CV is opened to the model; facts are fixed unless the skill switched the rule off (ADR 0007). */
export interface CvViewOptions {
  fixedFacts?: boolean;
}

export function isFixedSection(heading: string): boolean {
  return FIXED_SECTION.test(heading);
}

/**
 * Compact text of a CV with IDs (ADR 0003, token budget): `b` for paragraphs and bullets the model
 * may edit, `s` and `e` for sections and entries it may only insert after. Contact lines and the
 * name are left out: the CV needs no change there, and they are personal data.
 */
export function cvView(document: CvDocument, options: CvViewOptions = {}): CvView {
  const fixedFacts = options.fixedFacts ?? true;
  const refs = new Map<string, ViewRef>();
  const links = new Map<string, string>();
  const counters = { b: 0, e: 0, s: 0 };
  const next = (prefix: keyof typeof counters) => `${prefix}${++counters[prefix]}`;
  const linkId = (url: string) => {
    for (const [id, known] of links) if (known === url) return id;
    const id = `L${links.size + 1}`;
    links.set(id, url);
    return id;
  };
  const write = (runs: readonly TextRun[]) => runs.map((run) => runText(run, linkId)).join('');

  const lines: string[] = [];
  const first = document.header.lines[0];
  // A link in the first line makes it a contact line, not a headline.
  const headline = first !== undefined && first.every((run) => !run.link);
  if (headline) lines.push(`${HEADLINE_ID}: ${first.map((run) => run.text).join('')}`);

  document.sections.forEach((section, sectionIndex) => {
    const fixed = fixedFacts && isFixedSection(section.heading);
    const sectionId = next('s');
    refs.set(sectionId, { type: 'section', section: sectionIndex });
    lines.push(`${sectionId} ## ${section.heading}${fixed ? ' (fixed)' : ''}`);
    section.blocks.forEach((block, blockIndex) => {
      if (block.kind === 'entry') {
        const id = fixed ? '-' : next('e');
        if (!fixed) refs.set(id, { type: 'entry', section: sectionIndex, block: blockIndex });
        lines.push(`${id} = ${write(block.title)}${block.dates.length > 0 ? ` | ${write(block.dates)}` : ''}`);
        return;
      }
      const id = fixed ? '-' : next('b');
      if (!fixed) refs.set(id, { type: 'block', section: sectionIndex, block: blockIndex });
      lines.push(`${id} ${marker(block)} ${write(block.runs)}`);
    });
  });

  return { text: lines.join('\n'), refs, links, headline };
}

function marker(block: Exclude<CvBlock, { kind: 'entry' }>): string {
  return block.kind === 'bullet' ? '•' : '¶';
}

function runText(run: TextRun, linkId: (url: string) => string): string {
  // Spaces stay outside the markers, as Markdown expects: "**Go:** APIs", not "**Go: **APIs".
  const [, before = '', core = '', after = ''] = /^(\s*)(.*?)(\s*)$/s.exec(run.text) ?? [];
  if (core === '') return run.text;
  let text = core;
  if (run.link) text = `[${text}](${linkId(run.link)})`;
  if (run.bold) text = `**${text}**`;
  return `${before}${text}${after}`;
}

const TOKEN = /\*\*|\[([^\]]+)\]\(([^)]*)\)/g;

/**
 * Reads block text from the model back into runs: `**bold**` and `[text](L1)` links with IDs of
 * the base CV only. A block is one paragraph, so line breaks become spaces.
 */
export function parseBlockText(text: string, links: ReadonlyMap<string, string>): TextRun[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized === '') throw new SchemaInvalidError('A block text is empty');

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
    const [, label = '', id = ''] = match;
    const url = links.get(id);
    if (url === undefined)
      throw new SchemaInvalidError(`Unknown link ${JSON.stringify(id)}: use only link IDs from the CV, such as L1`);
    push(label, url);
  }
  push(normalized.slice(position));
  if (bold) throw new SchemaInvalidError('Unclosed ** in a block text');
  if (runs.length === 0) throw new SchemaInvalidError('A block text is empty');
  return runs;
}
