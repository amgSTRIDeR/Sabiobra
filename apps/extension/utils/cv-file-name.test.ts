import { describe, expect, it } from 'vitest';
import { cvFileName, guessedPlaceholders, tailoredFileName, unknownPlaceholders } from './cv-file-name';

describe('tailoredFileName', () => {
  it('names the tailored CV after its base file and the company', () => {
    expect(tailoredFileName('Frontend_CV.pdf', 'Brightloop')).toBe('Frontend_CV - Brightloop.pdf');
  });

  it('keeps the base name alone without a company', () => {
    expect(tailoredFileName('Frontend_CV.PDF', null)).toBe('Frontend_CV - tailored.pdf');
  });

  it('leaves out characters a file name cannot hold', () => {
    expect(tailoredFileName('CV.pdf', 'A/B: "Labs" <Inc>?')).toBe('CV - A B Labs Inc.pdf');
  });
});

/** Synthetic names only (PROJECT.md §14.4). */
describe('cvFileName', () => {
  const job = { base: 'Rivera_Jordan_CV.pdf', company: 'Brightloop', title: 'Senior Frontend Engineer' };

  it('names the CV as before when the skill has no file name of its own', () => {
    expect(cvFileName(undefined, job)).toBe('Rivera_Jordan_CV - Brightloop.pdf');
  });

  it('fills in the job title, the company and the base file', () => {
    const rule = { template: '{base} for {company}, {title}', underscores: false };
    expect(cvFileName(rule, job)).toBe('Rivera_Jordan_CV for Brightloop, Senior Frontend Engineer.pdf');
  });

  it('puts underscores for spaces when asked, in the values too', () => {
    const rule = { template: 'Rivera_Jordan_CV_{title}.pdf', underscores: true };
    expect(cvFileName(rule, job)).toBe('Rivera_Jordan_CV_Senior_Frontend_Engineer.pdf');
  });

  it('reads the placeholders in any case and keeps text it does not know', () => {
    const rule = { template: 'CV {Title} {role}', underscores: false };
    expect(cvFileName(rule, job)).toBe('CV Senior Frontend Engineer {role}.pdf');
  });

  it('reads a placeholder with spaces inside the braces', () => {
    const rule = { template: 'Rivera_Jordan_CV_{ title }-{Company}', underscores: true };
    expect(cvFileName(rule, job)).toBe('Rivera_Jordan_CV_Senior_Frontend_Engineer-Brightloop.pdf');
  });

  it('reads a placeholder with a typo as the one it is close to', () => {
    const rule = { template: 'Rivera_Jordan_CV_{titile}_{compnay}', underscores: true };
    expect(cvFileName(rule, job)).toBe('Rivera_Jordan_CV_Senior_Frontend_Engineer_Brightloop.pdf');
  });

  it('leaves out a value the job does not give, and the separator it leaves', () => {
    const rule = { template: 'Rivera_Jordan_CV_{title}', underscores: true };
    expect(cvFileName(rule, { ...job, title: null })).toBe('Rivera_Jordan_CV_tailored.pdf');
  });

  it('leaves out characters a file name cannot hold, from the page too', () => {
    const rule = { template: 'CV {company}', underscores: false };
    expect(cvFileName(rule, { ...job, company: 'A/B: "Labs" <Inc>?' })).toBe('CV A B Labs Inc.pdf');
  });

  it('never gives the base file name itself, so the CV never passes for the original', () => {
    expect(cvFileName({ template: '{base}', underscores: false }, job)).toBe('Rivera_Jordan_CV - tailored.pdf');
  });

  it('names the CV as before when nothing is left of the name', () => {
    expect(cvFileName({ template: '{title}', underscores: false }, { ...job, title: null })).toBe(
      'Rivera_Jordan_CV - Brightloop.pdf',
    );
  });

  it('keeps the name within 120 characters before .pdf', () => {
    const rule = { template: '{title}', underscores: false };
    const name = cvFileName(rule, { ...job, title: 'Engineer '.repeat(30) });
    expect(name.length).toBeLessThanOrEqual(124);
    expect(name.endsWith('.pdf')).toBe(true);
  });
});

describe('unknownPlaceholders', () => {
  it('names the placeholders the code cannot fill, once each', () => {
    expect(unknownPlaceholders('CV_{position}_{ Company }_{role}_{position}_{titel}')).toEqual(['{position}', '{role}']);
  });

  it('finds none in a template of known ones or plain text', () => {
    expect(unknownPlaceholders('{base} - {TITLE} {company}')).toEqual([]);
    expect(unknownPlaceholders('Rivera_Jordan_CV')).toEqual([]);
  });
});

describe('guessedPlaceholders', () => {
  it('says which typo is read as which placeholder', () => {
    expect(guessedPlaceholders('CV_{titile}_{Compnay}_{title}_{role}')).toEqual([
      { written: '{titile}', read: '{title}' },
      { written: '{Compnay}', read: '{company}' },
    ]);
  });
});
