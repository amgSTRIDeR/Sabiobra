import type { Skill } from '@sabiobra/contracts';

/** A shipped starting point (ADR 0004, decision 7): the user copies it into a skill and edits it. */
export type SkillTemplate = Pick<Skill, 'name' | 'capabilities' | 'instruction' | 'stopWhenNotFit'> & { id: string };

export const SKILL_TEMPLATES: readonly SkillTemplate[] = [
  {
    id: 'check-fit',
    name: 'Check fit',
    capabilities: ['analyze'],
    instruction: '',
    stopWhenNotFit: true,
  },
  {
    id: 'cv-for-job',
    name: 'CV for this job',
    capabilities: ['analyze', 'cv'],
    instruction: [
      'Lead with the experience closest to the required skills of the job.',
      'Use the words of the job for skills I have; never add a skill I do not have.',
      'Keep the CV as long as the base CV.',
      'Name the file <First>_<Last>_CV_<Job title>.pdf.',
    ].join('\n'),
    stopWhenNotFit: true,
  },
  {
    id: 'cv-and-letter',
    name: 'CV and cover letter',
    capabilities: ['analyze', 'cv', 'cover-letter'],
    instruction: [
      'CV: lead with the experience closest to the required skills of the job; never add a skill I do not have.',
      'Letter: 150 to 250 words, plain and specific; name two or three requirements of the job and how my experience meets them.',
      'Name the files <First>_<Last>_CV_<Job title>.pdf and <First>_<Last>_Cover_Letter_<Company>.pdf.',
    ].join('\n'),
    stopWhenNotFit: true,
  },
  {
    id: 'recruiter-message',
    name: 'Message to the recruiter',
    capabilities: ['analyze', 'text'],
    instruction: [
      'A short message to the recruiter of this job, at most 600 characters.',
      'Say which role I am writing about, the one or two strongest matches with the job, and ask for a short call.',
      'No greeting formulas, no flattery.',
    ].join('\n'),
    stopWhenNotFit: true,
  },
];
