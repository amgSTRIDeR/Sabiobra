import type { CvDocument, DocumentLibrary, DocumentStyle, FormField, FormFillWrite, Skill } from '@sabiobra/contracts';
import type { ReviewRow } from './form-review';

/** A CV the user may attach to a form: rendered to PDF only when the fill is approved. */
export interface CvChoice {
  fileName: string;
  /** Tailored for the current job, not a file of the library. */
  forJob?: boolean;
  document: CvDocument;
  style: DocumentStyle;
}

/** The CV tailored for this job first, when there is one, then the CVs of the library; one per file name. */
export function attachChoices(tailored: CvChoice | null, library: DocumentLibrary | null): CvChoice[] {
  const choices: CvChoice[] = tailored === null ? [] : [{ ...tailored, forJob: true }];
  for (const file of library?.files ?? []) {
    if (file.kind !== 'cv' || choices.some((choice) => choice.fileName === file.fileName)) continue;
    choices.push({ fileName: file.fileName, document: file.document, style: file.style });
  }
  return choices;
}

const CV_WORDS = /\b(resume|cv|curriculum( vitae)?)\b/;

/** A file input that asks for a CV (ADR 0010); a cover letter or a portfolio is left to the user. */
export function isCvField(field: FormField): boolean {
  if (field.unsupported !== 'file') return false;
  const text = `${field.label} ${field.name}`
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ');
  return CV_WORDS.test(text) && !/\bcover\b/.test(text);
}

/** Offers the first CV for each CV upload, under Check before filling: a file is attached only when ticked. */
export function offerCv(rows: readonly ReviewRow[], choices: readonly CvChoice[]): ReviewRow[] {
  const first = choices[0];
  if (first === undefined) return [...rows];
  return rows.map((row) =>
    isCvField(row.field)
      ? { ...row, group: 'check', value: first.fileName, proposed: first.fileName, selected: false, reason: null }
      : row,
  );
}

/** The write that attaches the rendered PDF of the row's CV. */
export function fileWrite(row: ReviewRow, pdf: Uint8Array): FormFillWrite {
  return { fieldId: row.field.id, value: row.value, overwrite: false, file: { name: row.value, data: toBase64(pdf) } };
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  // In parts: spreading a whole PDF into one call can exceed the argument limit.
  for (let start = 0; start < bytes.length; start += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  }
  return btoa(binary);
}

/** The skills that can tailor a CV from the form: the one the user ran last first, then the others in order. */
export function cvSkills(skills: readonly Skill[], lastSkillId: string | null): Skill[] {
  const writing = skills.filter((skill) => skill.capabilities.includes('cv'));
  const last = writing.find((skill) => skill.id === lastSkillId);
  return last === undefined ? writing : [last, ...writing.filter((skill) => skill !== last)];
}
