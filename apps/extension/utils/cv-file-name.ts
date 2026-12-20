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
const PLACEHOLDER = /\{\s*(base|company|title)\s*\}/gi;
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
    rule.template.replace(/\.pdf$/i, '').replace(PLACEHOLDER, (_, key: string) => values[key.toLowerCase()] ?? ''),
  );
  if (rule.underscores) stem = stem.replace(/\s+/g, '_').replace(/_+/g, '_');
  stem = stem.replace(LOOSE_ENDS, '').slice(0, MAX_STEM).replace(LOOSE_ENDS, '');
  if (stem === '') return fallback;
  if (stem === clean(base)) stem += rule.underscores ? '_tailored' : ' - tailored';
  return `${stem}.pdf`;
}

/** The placeholders of a template the code cannot fill, such as a typo: shown under the field. */
export function unknownPlaceholders(template: string): string[] {
  const unknown = [...template.matchAll(ANY_PLACEHOLDER)]
    .filter((match) => !/^(base|company|title)$/i.test(match[1]!))
    .map((match) => `{${match[1]}}`);
  return [...new Set(unknown)];
}
