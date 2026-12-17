import { describe, expect, it } from 'vitest';
import type { JobExtraction } from '@sabiobra/job-analyzer';
import { jobSubject, subjectLine } from './result-subject';

const fact = (text: string) => ({ text, sourceBlockIds: ['b1'] });

const extraction = (title: string | null, company: string | null): JobExtraction => ({
  title: title === null ? null : fact(title),
  company: company === null ? null : fact(company),
  workMode: null,
  location: null,
  employmentType: null,
  schedule: null,
  salary: null,
  eligibility: [],
  requirements: [],
});

describe('subjectLine', () => {
  it('joins what and who', () => {
    expect(subjectLine({ what: 'Backend Engineer', who: 'Example Corp' }, 'Jobs at Example')).toBe(
      'Backend Engineer · Example Corp',
    );
  });

  it('shows the one field found', () => {
    expect(subjectLine({ what: 'Backend Engineer', who: null }, 'Page')).toBe('Backend Engineer');
    expect(subjectLine({ what: null, who: 'Example Corp' }, 'Page')).toBe('Example Corp');
  });

  it('falls back to the page title without either field', () => {
    expect(subjectLine({ what: null, who: '  ' }, ' Jobs at Example ')).toBe('Jobs at Example');
  });

  it('is null without fields and without a page title', () => {
    expect(subjectLine({ what: null, who: null }, '   ')).toBeNull();
  });

  it('trims the fields', () => {
    expect(subjectLine({ what: ' Backend Engineer ', who: ' Example Corp\n' }, 'Page')).toBe('Backend Engineer · Example Corp');
  });
});

describe('jobSubject', () => {
  it('takes the job title and the company', () => {
    expect(jobSubject(extraction('Backend Engineer', 'Example Corp'))).toEqual({ what: 'Backend Engineer', who: 'Example Corp' });
  });

  it('leaves out what the posting does not state', () => {
    expect(jobSubject(extraction(null, null))).toEqual({ what: null, who: null });
  });
});
