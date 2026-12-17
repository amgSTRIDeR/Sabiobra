import { describe, expect, it } from 'vitest';
import { tailoredFileName } from './cv-file-name';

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
