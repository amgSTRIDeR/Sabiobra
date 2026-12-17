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
