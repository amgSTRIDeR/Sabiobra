import { describe, expect, it } from 'vitest';
import { skillLine } from './skill-line';

describe('skillLine', () => {
  it('says the fit check comes first', () => {
    expect(skillLine(['analyze', 'cv'])).toBe('Fit check, then a tailored CV');
    expect(skillLine(['analyze', 'cv', 'cover-letter'])).toBe('Fit check, then a tailored CV and a cover letter');
  });

  it('names a fit check alone', () => {
    expect(skillLine(['analyze'])).toBe('Fit check');
  });

  it('names what a skill without a fit check writes', () => {
    expect(skillLine(['cv'])).toBe('A tailored CV, no fit check');
    expect(skillLine(['cover-letter', 'text'])).toBe('A cover letter and a text, no fit check');
  });
});
