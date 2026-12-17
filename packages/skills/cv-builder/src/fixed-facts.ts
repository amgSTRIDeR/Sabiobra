import type { CvDocument } from '@sabiobra/contracts';
import { cvView, isFixedSection } from './cv-view';

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Checks by code that the tailored CV keeps the fixed facts of the base (PROJECT.md §10.2): the name,
 * the contact lines, the sections, every entry (title, employer, dates) and the fixed sections
 * (education, certificates, languages). The patch cannot change them; this check keeps it so
 * whatever changes upstream. Any violation blocks export.
 */
export function fixedFactViolations(base: CvDocument, tailored: CvDocument): string[] {
  const violations: string[] = [];
  if (base.header.name !== tailored.header.name) violations.push('The name differs from the base CV.');
  // The headline is the one header line the tailoring may replace.
  const from = cvView(base).headline ? 1 : 0;
  if (!same(base.header.lines.slice(from), tailored.header.lines.slice(from))) {
    violations.push('The contact lines differ from the base CV.');
  }
  const headings = (document: CvDocument) => document.sections.map((section) => section.heading);
  if (!same(headings(base), headings(tailored))) {
    // Without the same sections the rest cannot be compared section by section.
    violations.push('The sections differ from the base CV.');
    return violations;
  }
  base.sections.forEach((section, index) => {
    const other = tailored.sections[index]!;
    if (isFixedSection(section.heading)) {
      if (!same(section.blocks, other.blocks))
        violations.push(`${section.heading}: this section is fixed and differs from the base CV.`);
      return;
    }
    const entries = (blocks: typeof section.blocks) => blocks.filter((block) => block.kind === 'entry');
    if (!same(entries(section.blocks), entries(other.blocks))) {
      violations.push(`${section.heading}: the entries differ from the base CV.`);
    }
  });
  return violations;
}
