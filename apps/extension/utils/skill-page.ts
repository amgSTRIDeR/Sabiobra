import type { PageCapture, Skill } from '@sabiobra/contracts';
import type { TextPage } from '@sabiobra/text-writer';

/** The page as the letter and texts of the skill get it: the analysed blocks, or null when the skill does not read it. */
export function skillPage(skill: Skill, capture: PageCapture): TextPage | null {
  return skill.readPage ? { title: capture.title, blocks: capture.blocks } : null;
}
