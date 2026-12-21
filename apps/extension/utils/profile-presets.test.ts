import { describe, expect, it } from 'vitest';
import { EMPTY_DOCUMENT_LIBRARY, skillsSchema } from '@sabiobra/contracts';
import { SKILL_TEMPLATES } from './skill-templates';
import {
  nextStep,
  PROFILE_PRESETS,
  presetData,
  previousStep,
  readSetup,
  SETUP_KEY,
  setupAt,
  setupSteps,
  startStep,
} from './profile-presets';
import { PROFILE_DATA_KEYS } from './profiles';

describe('presets', () => {
  // ADR 0011: presets are data; Job search and General come first.
  it('ships Job search and General', () => {
    expect(PROFILE_PRESETS.map((preset) => preset.id)).toEqual(['job-search', 'general']);
  });

  it('gives Job search the shipped job skills and a setup to go through', () => {
    const data = presetData('job-search');

    const skills = skillsSchema.parse(data.skills);
    expect(skills.skills.map((skill) => skill.templateId)).toEqual(SKILL_TEMPLATES.map((template) => template.id));
    expect(data[SETUP_KEY]).toEqual({ version: 1, hidden: false });
  });

  it('gives General one free skill that reads the page', () => {
    const skills = skillsSchema.parse(presetData('general').skills);

    expect(skills.skills).toHaveLength(1);
    expect(skills.skills[0]).toMatchObject({ name: 'Ask about this page', capabilities: ['text'], readPage: true });
    expect(skills.skills[0]!.instruction).not.toBe('');
  });

  it('holds only data a profile keeps, and no personal data', () => {
    for (const preset of PROFILE_PRESETS) {
      const data = presetData(preset.id);
      expect(Object.keys(data).every((key) => PROFILE_DATA_KEYS.includes(key))).toBe(true);
      expect(data['user.context']).toBeUndefined();
      expect(data['user.formCard']).toBeUndefined();
    }
  });
});

describe('setupSteps', () => {
  const empty = {
    aboutMe: '',
    fields: [],
    library: EMPTY_DOCUMENT_LIBRARY,
    skills: 0,
  };

  it('lists the steps in order, none done for an empty profile', () => {
    expect(setupSteps(empty).map((step) => [step.id, step.done])).toEqual([
      ['background', false],
      ['library', false],
      ['form', false],
      ['skills', false],
    ]);
  });

  it('marks a step done by what the profile holds', () => {
    const steps = setupSteps({
      aboutMe: 'Painter based in Valparaíso',
      fields: [{ label: 'GitHub', value: 'https://github.com/robin', type: 'link' as const }],
      library: EMPTY_DOCUMENT_LIBRARY,
      skills: 2,
    });

    expect(steps.filter((step) => step.done).map((step) => step.id)).toEqual(['background', 'form', 'skills']);
  });

  it('counts any field as autofill data', () => {
    const steps = setupSteps({ ...empty, fields: [{ label: 'Pronouns', value: 'they' }] });
    expect(steps.find((step) => step.id === 'form')?.done).toBe(true);
  });
});

describe('the setup wizard', () => {
  const none = setupSteps({ aboutMe: '', fields: [], library: EMPTY_DOCUMENT_LIBRARY, skills: 0 });

  it('reads a new profile as the wizard, from no step yet', () => {
    expect(readSetup({ version: 1, hidden: false })).toEqual({ mode: 'wizard', step: null });
  });

  it('reads a paused or a moved-on wizard with its step', () => {
    expect(readSetup(setupAt('paused', 'form'))).toEqual({ mode: 'paused', step: 'form' });
    expect(readSetup(setupAt('wizard', 'library'))).toEqual({ mode: 'wizard', step: 'library' });
  });

  // Links were a step of their own before they joined the autofill fields.
  it('opens a wizard left at the links step at the autofill data', () => {
    expect(readSetup({ version: 1, hidden: false, paused: true, step: 'links' })).toEqual({ mode: 'paused', step: 'form' });
  });

  it('shows nothing for a profile without setup, a hidden one or an unreadable value', () => {
    expect(readSetup(undefined)).toEqual({ mode: 'off' });
    expect(readSetup({ version: 1, hidden: true })).toEqual({ mode: 'off' });
    expect(readSetup({ version: 1, hidden: false, step: 'nowhere' })).toEqual({ mode: 'off' });
    expect(readSetup('wizard')).toEqual({ mode: 'off' });
  });

  it('starts at the step the user left', () => {
    expect(startStep('form', none)).toBe('form');
  });

  it('starts a new wizard at the first step not done', () => {
    const steps = none.map((step) => (step.id === 'background' || step.id === 'library' ? { ...step, done: true } : step));
    expect(startStep(null, steps)).toBe('form');
  });

  it('starts at the last step when every step is done', () => {
    expect(
      startStep(
        null,
        none.map((step) => ({ ...step, done: true })),
      ),
    ).toBe('skills');
  });

  it('goes forward and back in order, and stops at both ends', () => {
    expect(nextStep('background')).toBe('library');
    expect(nextStep('library')).toBe('form');
    expect(nextStep('form')).toBe('skills');
    expect(nextStep('skills')).toBeNull();
    expect(previousStep('library')).toBe('background');
    expect(previousStep('background')).toBeNull();
  });
});
