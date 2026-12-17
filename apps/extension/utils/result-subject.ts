import type { JobExtraction } from '@sabiobra/job-analyzer';

/** The two subject fields of a result, "what · who" (ADR 0006); null when not found. */
export interface SubjectFields {
  what: string | null;
  who: string | null;
}

/**
 * The subject of a result: the fields found, joined as "what · who", else the page title; null
 * when there is neither.
 */
export function subjectLine(fields: SubjectFields, pageTitle: string): string | null {
  const parts = [fields.what, fields.who].map((part) => part?.trim() ?? '').filter((part) => part !== '');
  if (parts.length > 0) return parts.join(' · ');
  const title = pageTitle.trim();
  return title === '' ? null : title;
}

/** The Jobs subject fields: job title · company. Moves into the Jobs pack (stage P). */
export function jobSubject(extraction: JobExtraction): SubjectFields {
  return { what: extraction.title?.text ?? null, who: extraction.company?.text ?? null };
}
