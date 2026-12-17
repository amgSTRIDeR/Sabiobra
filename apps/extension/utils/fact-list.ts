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
