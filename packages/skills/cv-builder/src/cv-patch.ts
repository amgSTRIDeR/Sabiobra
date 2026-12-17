import { SchemaInvalidError, type CvBlock, type CvDocument, type TextRun } from '@sabiobra/contracts';
import { cvView, type CvViewOptions, HEADLINE_ID, isFixedSection, parseBlockText } from './cv-view';

/** What `cv-builder.tailor` answers with instead of a whole CV (ADR 0003, token budget). */
export type CvOperation =
  | { op: 'replace'; id: string; text: string }
  | { op: 'insert'; after: string; kind: 'bullet' | 'paragraph'; text: string }
  | { op: 'delete'; id: string }
  | { op: 'move'; id: string; after: string };

/**
 * How a block of the tailored CV differs from the base CV, for the user to see what changed and to
 * go back to it: `original` is the base block, null for a line that is not in the base. `edited`
 * marks the user's own edits in the side panel.
 */
export type BlockChange =
  { kind: 'added' } | { kind: 'changed'; original: CvBlock } | { kind: 'moved' } | { kind: 'edited'; original: CvBlock | null };

/** The changes of a patch, laid out like the patched CV: one entry per section and block. */
export interface CvChanges {
  /** The base headline when the tailoring or the user replaced it. */
  headline: { kind: 'changed' | 'edited'; original: TextRun[] } | null;
  blocks: (BlockChange | null)[][];
  /** Base blocks that were deleted. */
  removed: number;
}

interface Item {
  id: string | null;
  block: CvBlock;
  change: BlockChange | null;
  /** The entry the block belongs to, or its section when it comes before any entry. */
  owner: string;
}

const reject = (message: string) => new SchemaInvalidError(message);

/**
 * Applies the model's operations to a copy of the base CV. IDs are those of `cvView(base)` and keep
 * pointing at the base blocks while the operations run. Only paragraphs, bullets and the headline
 * can change; entries and headings are anchors; blocks never leave their entry (ADR 0003). With the
 * facts open (ADR 0007), entries can be replaced and fixed sections edited like any other.
 */
export function applyCvPatch(base: CvDocument, operations: readonly CvOperation[], options: CvViewOptions = {}): CvDocument {
  return patch(base, operations, options).document;
}

/** What the operations change, block by block, in the layout of `applyCvPatch`'s result. */
export function cvChanges(base: CvDocument, operations: readonly CvOperation[], options: CvViewOptions = {}): CvChanges {
  return patch(base, operations, options).changes;
}

function patch(
  base: CvDocument,
  operations: readonly CvOperation[],
  options: CvViewOptions,
): { document: CvDocument; changes: CvChanges } {
  const fixedFacts = options.fixedFacts ?? true;
  let headline: CvChanges['headline'] = null;
  let removed = 0;
  const view = cvView(base, options);
  const ids = new Map<string, string>();
  for (const [id, ref] of view.refs) ids.set(`${ref.type === 'section' ? ref.section : `${ref.section}/${ref.block}`}`, id);

  const header = structuredClone(base.header);
  const sections = base.sections.map((section, sectionIndex) => {
    let owner = ids.get(`${sectionIndex}`)!;
    const items = section.blocks.map((block, blockIndex): Item => {
      const id = ids.get(`${sectionIndex}/${blockIndex}`) ?? null;
      if (block.kind === 'entry' && id !== null) owner = id;
      return { id, block: structuredClone(block), change: null, owner: block.kind === 'entry' ? (id ?? owner) : owner };
    });
    return {
      heading: section.heading,
      fixed: fixedFacts && isFixedSection(section.heading),
      id: ids.get(`${sectionIndex}`)!,
      items,
    };
  });

  const find = (id: string) => {
    for (const section of sections) {
      if (section.id === id) return { section, item: null };
      const item = section.items.find((candidate) => candidate.id === id);
      if (item) return { section, item };
    }
    throw reject(`Unknown or deleted ID ${JSON.stringify(id)}`);
  };
  const editable = (id: string) => {
    const found = find(id);
    if (found.item === null || found.item.block.kind === 'entry') {
      throw reject(`${JSON.stringify(id)} is a section or an entry: only paragraphs and bullets (b…) can change`);
    }
    return { section: found.section, item: found.item };
  };

  // Items placed after an anchor, so that several inserts after one anchor keep their order.
  const lastPlaced = new Map<string, Item>();
  const place = (anchor: string, item: Item, requiredOwner: string | null) => {
    const found = find(anchor);
    if (found.section.fixed) throw reject(`Section ${found.section.heading} is fixed`);
    const owner = found.item === null ? found.section.id : found.item.block.kind === 'entry' ? found.item.id! : found.item.owner;
    if (requiredOwner !== null && owner !== requiredOwner)
      throw reject(`A block can only move within its own entry or section part`);
    const previous = lastPlaced.get(anchor);
    const target = previous && found.section.items.includes(previous) ? previous : found.item;
    const index = target === null ? 0 : found.section.items.indexOf(target) + 1;
    found.section.items.splice(index, 0, { ...item, owner });
    lastPlaced.set(anchor, found.section.items[index]!);
  };

  for (const operation of operations) {
    if (operation.op === 'replace' && operation.id === HEADLINE_ID) {
      if (!view.headline) throw reject('This CV has no headline to replace');
      // The headline keeps the weight of the base one.
      const bold = header.lines[0]!.every((run) => run.bold);
      headline ??= { kind: 'changed', original: structuredClone(base.header.lines[0]!) };
      header.lines[0] = parseBlockText(operation.text, view.links).map((run) => (bold ? { ...run, bold: true } : run));
    } else if (operation.op === 'replace' && !fixedFacts && find(operation.id).item?.block.kind === 'entry') {
      const item = find(operation.id).item!;
      const entry = item.block as Extract<CvBlock, { kind: 'entry' }>;
      if (item.change?.kind !== 'changed') item.change = { kind: 'changed', original: entry };
      item.block = parseEntryText(operation.text, entry.dates.length > 0, view.links);
    } else if (operation.op === 'replace') {
      const { item } = editable(operation.id);
      if (item.block.kind !== 'entry') {
        if (item.change?.kind !== 'changed') item.change = { kind: 'changed', original: item.block };
        item.block = { kind: item.block.kind, runs: parseBlockText(operation.text, view.links) };
      }
    } else if (operation.op === 'delete') {
      const { section, item } = editable(operation.id);
      section.items.splice(section.items.indexOf(item), 1);
      removed += 1;
    } else if (operation.op === 'move') {
      const { section, item } = editable(operation.id);
      if (find(operation.after).section !== section) throw reject('A block can only move within its own section');
      section.items.splice(section.items.indexOf(item), 1);
      item.change ??= { kind: 'moved' };
      place(operation.after, item, item.owner);
    } else {
      const block: CvBlock = { kind: operation.kind, runs: parseBlockText(operation.text, view.links) };
      place(operation.after, { id: null, block, change: { kind: 'added' }, owner: '' }, null);
    }
  }

  return {
    document: {
      version: 1,
      header,
      sections: sections.map((section) => ({ heading: section.heading, blocks: section.items.map((item) => item.block) })),
    },
    changes: { headline, blocks: sections.map((section) => section.items.map((item) => item.change)), removed },
  };
}

/** An entry line as the view writes it: the dates, when the base entry has them, follow the last " | ". */
function parseEntryText(text: string, withDates: boolean, links: ReadonlyMap<string, string>): CvBlock {
  if (!withDates) return { kind: 'entry', title: parseBlockText(text, links), dates: [] };
  const cut = text.lastIndexOf(' | ');
  if (cut < 0) throw reject('Write an entry as its title, " | " and its dates');
  return { kind: 'entry', title: parseBlockText(text.slice(0, cut), links), dates: parseBlockText(text.slice(cut + 3), links) };
}
