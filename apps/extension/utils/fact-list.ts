/**
 * About me as a list of facts, one per line of the stored text (PROJECT.md §9.1): the model cites
 * each line as a fact, so the editor makes the lines visible as rows. These functions edit the list
 * and say where the cursor goes; the stored text stays one string.
 */

/** Where the cursor goes after an edit: a fact and a position in it. */
export interface FactFocus {
  index: number;
  cursor: number;
}

export interface FactEdit {
  facts: string[];
  focus: FactFocus;
}

export function factsFromText(text: string): string[] {
  return text.split('\n');
}

export function textFromFacts(facts: readonly string[]): string {
  return facts.join('\n');
}

/** Enter: the text after the cursor becomes the next fact; a selection is dropped first. */
export function splitFact(facts: readonly string[], index: number, start: number, end: number): FactEdit {
  const fact = facts[index]!;
  const next = [...facts];
  next.splice(index, 1, fact.slice(0, start), fact.slice(end));
  return { facts: next, focus: { index: index + 1, cursor: 0 } };
}

/** Backspace at the start of a fact: it joins the fact before; null for the first fact. */
export function mergeWithPrevious(facts: readonly string[], index: number): FactEdit | null {
  if (index === 0) return null;
  const previous = facts[index - 1]!;
  const next = [...facts];
  next.splice(index - 1, 2, previous + facts[index]!);
  return { facts: next, focus: { index: index - 1, cursor: previous.length } };
}

/**
 * Typing or pasting over a selection of one fact: each line break of the text starts a new fact.
 * Null when About me would grow past `maxLength`.
 */
export function insertText(
  facts: readonly string[],
  index: number,
  start: number,
  end: number,
  text: string,
  maxLength: number,
): FactEdit | null {
  const fact = facts[index]!;
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const before = fact.slice(0, start);
  const after = fact.slice(end);
  const inserted = lines.map((line, position) => (position === 0 ? before : '') + line);
  const lastIndex = inserted.length - 1;
  const cursor = inserted[lastIndex]!.length;
  inserted[lastIndex] += after;
  const next = [...facts];
  next.splice(index, 1, ...inserted);
  if (textFromFacts(next).length > maxLength) return null;
  return { facts: next, focus: { index: index + lastIndex, cursor } };
}

/** Delete: the fact goes; an emptied list keeps one empty fact to type in. */
export function removeFact(facts: readonly string[], index: number): string[] {
  const next = facts.filter((_, position) => position !== index);
  return next.length === 0 ? [''] : next;
}

const NUMBER_WORDS = new Map(
  ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'].map(
    (word, value) => [word, String(value)],
  ),
);
const STOP_WORDS = new Set(
  'a an the of in on at for to and or with by from as is are was am be i me my them their it its this that'.split(' '),
);

/** The words that carry a fact: lower case, numbers as digits, without small words or a plural s. */
function wordsOf(fact: string): Set<string> {
  const words = fact
    .toLowerCase()
    .split(/[^\p{L}\p{N}+#]+/u)
    .filter((word) => word !== '' && !STOP_WORDS.has(word))
    .map((word) => NUMBER_WORDS.get(word) ?? word)
    .map((word) => (word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word));
  return new Set(words);
}

/**
 * Whether two facts say the same: the same words, or the shorter one's words nearly all in the
 * longer one, which says little more. Short facts must match word for word, so "Go, 5 years" and
 * "Python, 5 years" stay apart.
 */
function sameFact(a: Set<string>, b: Set<string>): boolean {
  if (a.size === 0 || b.size === 0) return false;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  const shared = [...small].filter((word) => large.has(word)).length;
  if (shared === large.size && shared === small.size) return true;
  return small.size >= 3 && shared / small.size >= 0.8 && shared / large.size >= 0.6;
}

/** For each fact, the earlier fact it repeats, or null: found by code, without a model. */
export function repeats(facts: readonly string[]): (number | null)[] {
  const words = facts.map(wordsOf);
  return words.map((own, index) => {
    const earlier = words.findIndex((other, position) => position < index && sameFact(own, other));
    return earlier === -1 ? null : earlier;
  });
}

const LIST_MARK = /^\s*(?:[-*•–·]|\d+[.)])\s+/;

/**
 * The facts a pasted or loaded text adds: one per line, without list marks; `known` counts the
 * lines left out because the list, or an earlier line, already says them.
 */
export function factsToAdd(facts: readonly string[], text: string): { add: string[]; known: number } {
  const kept = facts.filter((fact) => fact.trim() !== '').map(wordsOf);
  const add: string[] = [];
  let known = 0;
  for (const line of text.replace(/\r\n?/g, '\n').split('\n')) {
    const fact = line.replace(LIST_MARK, '').trim();
    if (fact === '') continue;
    const words = wordsOf(fact);
    if (kept.some((other) => sameFact(words, other))) {
      known += 1;
      continue;
    }
    kept.push(words);
    add.push(fact);
  }
  return { add, known };
}

/** A Markdown file as plain lines: headings name sections, not facts, so they go; marks of style go too. */
export function textFromMarkdown(markdown: string): string {
  return markdown
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .filter((line) => !/^\s*#{1,6}\s/.test(line))
    .map((line) =>
      line
        .replace(/^\s*>\s?/, '')
        .replace(/^(\s*)\d+[.)]\s+/, '$1- ')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/(\*\*|__)(.+?)\1/g, '$2')
        .replace(/(\*|_|`)(.+?)\1/g, '$2'),
    )
    .join('\n');
}
