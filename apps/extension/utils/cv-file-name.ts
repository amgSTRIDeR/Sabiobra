// Characters Windows, macOS or Chrome's download shelf refuse in a file name, and control characters.
// biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are what this removes.
const UNSAFE = /[\\/:*?"<>|\u0000-\u001f]+/g;

const clean = (text: string) => text.replace(UNSAFE, ' ').replace(/\s+/g, ' ').trim();

/** The file name of a tailored CV: its base file's name and the company, so several downloads differ. */
export function tailoredFileName(baseName: string, company: string | null): string {
  const stem = clean(baseName.replace(/\.pdf$/i, '')) || 'CV';
  const suffix = company === null ? '' : clean(company);
  return `${stem} - ${suffix || 'tailored'}.pdf`;
}

/** The skill's own name for its CVs (`Skill.cvFileName`). */
export interface CvFileNameRule {
  /** With {base}, {company} and {title}; ".pdf" is added. */
  template: string;
  /** Spaces become underscores, in the values as well. */
  underscores: boolean;
}

const MAX_STEM = 120;
const KEYS = ['base', 'company', 'title'] as const;
type Key = (typeof KEYS)[number];
const ANY_PLACEHOLDER = /\{\s*([^{}]*?)\s*\}/g;
// Separators a missing value leaves at either end.
const LOOSE_ENDS = /^[\s_.,-]+|[\s_.,-]+$/g;

/**
 * The file name of a tailored CV, by the skill's rule or else as `tailoredFileName`. Built by code,
 * never by the model, so the page cannot name the file. Never the base file's own name, so the
 * tailored CV is never taken for the original.
 */
export function cvFileName(
  rule: CvFileNameRule | undefined,
  job: { base: string; company: string | null; title: string | null },
): string {
  const fallback = tailoredFileName(job.base, job.company);
  if (rule === undefined) return fallback;
  const base = job.base.replace(/\.pdf$/i, '');
  const values: Record<string, string | null> = { base, company: job.company, title: job.title };
  let stem = clean(
    rule.template.replace(/\.pdf$/i, '').replace(ANY_PLACEHOLDER, (written, name: string) => {
      const key = placeholderKey(name);
      return key === null ? written : (values[key] ?? '');
    }),
  );
  if (rule.underscores) stem = stem.replace(/\s+/g, '_').replace(/_+/g, '_');
  stem = stem.replace(LOOSE_ENDS, '').slice(0, MAX_STEM).replace(LOOSE_ENDS, '');
  if (stem === '') return fallback;
  if (stem === clean(base)) stem += rule.underscores ? '_tailored' : ' - tailored';
  return `${stem}.pdf`;
}

/**
 * The placeholder a name stands for: one written in any case, or with a typo of up to two letters
 * when it is closer to one placeholder than to the others. Null when it stands for none.
 */
function placeholderKey(name: string): Key | null {
  const lower = name.toLowerCase();
  const distances = KEYS.map((key) => ({ key, distance: editDistance(lower, key) }));
  const best = Math.min(...distances.map(({ distance }) => distance));
  const closest = distances.filter(({ distance }) => distance === best);
  return best <= 2 && closest.length === 1 ? closest[0]!.key : null;
}

/** Edits from one word to another: letters added, removed, changed or two next ones swapped. */
function editDistance(a: string, b: string): number {
  const rows = Array.from({ length: a.length + 1 }, (_, i) =>
    Array.from({ length: b.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)),
  );
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let best = Math.min(rows[i - 1]![j]! + 1, rows[i]![j - 1]! + 1, rows[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) best = Math.min(best, rows[i - 2]![j - 2]! + 1);
      rows[i]![j] = best;
    }
  }
  return rows[a.length]![b.length]!;
}

/** The placeholders of a template the code cannot fill: shown under the field. */
export function unknownPlaceholders(template: string): string[] {
  const unknown = [...template.matchAll(ANY_PLACEHOLDER)]
    .filter((match) => placeholderKey(match[1]!) === null)
    .map((match) => `{${match[1]}}`);
  return [...new Set(unknown)];
}

/** The placeholders written with a typo and the ones they are read as: shown under the field. */
export function guessedPlaceholders(template: string): { written: string; read: string }[] {
  const guessed = new Map<string, string>();
  for (const match of template.matchAll(ANY_PLACEHOLDER)) {
    const name = match[1]!;
    const key = placeholderKey(name);
    if (key !== null && name.toLowerCase() !== key) guessed.set(`{${name}}`, `{${key}}`);
  }
  return [...guessed].map(([written, read]) => ({ written, read }));
}
