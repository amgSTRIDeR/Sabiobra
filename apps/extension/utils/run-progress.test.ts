import { describe, expect, it } from 'vitest';
import { runProgress } from './run-progress';

const plan = { analysisSteps: 4, cv: true, letter: false, text: false };

describe('runProgress', () => {
  it('counts reading the page, the analysis steps and the CV', () => {
    expect(runProgress(plan, { phase: 'read' })).toEqual({ done: 0, total: 6, text: 'reading the page' });
    expect(runProgress({ analysisSteps: 1, cv: false, letter: false, text: false }, { phase: 'read' }).total).toBe(2);
  });

  it('counts the steps before the one that runs as done', () => {
    expect(runProgress(plan, { phase: 'analysis', step: 0, text: 'reading the job' })).toEqual({
      done: 1,
      total: 6,
      text: 'reading the job',
    });
    expect(runProgress(plan, { phase: 'analysis', step: 3, text: 'matching' }).done).toBe(4);
    expect(runProgress(plan, { phase: 'cv', text: 'writing the CV' })).toEqual({ done: 5, total: 6, text: 'writing the CV' });
  });

  it('never counts the running step as done', () => {
    expect(
      runProgress({ analysisSteps: 2, cv: false, letter: false, text: false }, { phase: 'analysis', step: 7, text: 'x' }).done,
    ).toBe(2);
    expect(runProgress({ analysisSteps: 2, cv: false, letter: false, text: false }, { phase: 'cv', text: 'x' }).done).toBe(2);
  });
});

describe('runProgress with a text', () => {
  it('counts the text as the last step, after the CV', () => {
    const both = { analysisSteps: 4, cv: true, letter: false, text: true };
    expect(runProgress(both, { phase: 'read' }).total).toBe(7);
    expect(runProgress(both, { phase: 'cv', text: 'writing the CV' }).done).toBe(5);
    expect(runProgress(both, { phase: 'text', text: 'writing the text' })).toEqual({
      done: 6,
      total: 7,
      text: 'writing the text',
    });
    expect(runProgress({ analysisSteps: 1, cv: false, letter: false, text: true }, { phase: 'text', text: 'x' })).toEqual({
      done: 2,
      total: 3,
      text: 'x',
    });
  });
});

describe('runProgress with a cover letter', () => {
  it('counts the letter after the CV and before the text', () => {
    const all = { analysisSteps: 4, cv: true, letter: true, text: true };
    expect(runProgress(all, { phase: 'read' }).total).toBe(8);
    expect(runProgress(all, { phase: 'letter', text: 'writing the letter' })).toEqual({
      done: 6,
      total: 8,
      text: 'writing the letter',
    });
    expect(runProgress(all, { phase: 'text', text: 'x' }).done).toBe(7);
    expect(runProgress({ analysisSteps: 1, cv: false, letter: true, text: false }, { phase: 'letter', text: 'x' }).done).toBe(2);
  });
});
