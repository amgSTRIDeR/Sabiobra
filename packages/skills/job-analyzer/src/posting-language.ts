import type { JobExtraction } from './extraction';

/**
 * Frequent words that belong to one language only, so that one shared word ("de", "in", "para") does
 * not tip the count.
 */
const WORDS: Record<string, string[]> = {
  English: ['the', 'and', 'with', 'of', 'to', 'for', 'you', 'our', 'we', 'experience', 'years', 'skills', 'knowledge', 'strong'],
  Spanish: ['y', 'el', 'los', 'las', 'con', 'del', 'experiencia', 'años', 'conocimiento', 'conocimientos', 'sobre', 'equipo'],
  Portuguese: ['e', 'com', 'os', 'do', 'da', 'experiência', 'anos', 'conhecimento', 'não', 'em', 'você', 'trabalhar'],
  German: ['und', 'der', 'die', 'das', 'mit', 'für', 'erfahrung', 'jahre', 'oder', 'kenntnisse', 'sie', 'wir', 'von'],
  French: ['et', 'le', 'les', 'des', 'avec', 'pour', 'expérience', 'ans', 'du', 'vous', 'nous', 'connaissance', 'connaissances'],
};

/** Fewer hits than this is too little text to tell. */
const MIN_HITS = 3;

/**
 * The language a text is written in, by its frequent words (Cyrillic counts as Russian); null when
 * the text is too short or two languages are close.
 */
export function languageOfText(text: string): string | null {
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  const cyrillic = words.filter((word) => /\p{Script=Cyrillic}/u.test(word)).length;
  if (cyrillic > words.length / 2 && cyrillic >= MIN_HITS) return 'Russian';
  const counts = Object.entries(WORDS)
    .map(([language, list]) => ({ language, hits: words.filter((word) => list.includes(word)).length }))
    .sort((a, b) => b.hits - a.hits);
  const [first, second] = counts;
  if (first === undefined || first.hits < MIN_HITS) return null;
  return second !== undefined && first.hits < second.hits * 2 ? null : first.language;
}

/**
 * The language the posting is written in, from its requirements and conditions in the posting's own
 * words: a job that names no language is most likely worked in this one (asked 2026-12-25).
 */
export function postingLanguage(extraction: JobExtraction): string | null {
  return languageOfText([...extraction.requirements, ...extraction.eligibility].map((item) => item.text).join('. '));
}
