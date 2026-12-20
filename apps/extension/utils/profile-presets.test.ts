import { describe, expect, it } from 'vitest';
import { EMPTY_DOCUMENT_LIBRARY, EMPTY_FORM_CARD, skillsSchema } from '@sabiobra/contracts';
import { SKILL_TEMPLATES } from './skill-templates';
import { PROFILE_PRESETS, presetData, SETUP_KEY, setupSteps } from './profile-presets';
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
    card: EMPTY_FORM_CARD,
    library: EMPTY_DOCUMENT_LIBRARY,
    skills: 0,
  };

  it('lists the steps in order, none done for an empty profile', () => {
    expect(setupSteps(empty).map((step) => [step.id, step.done])).toEqual([
      ['background', false],
      ['links', false],
      ['form', false],
      ['library', false],
      ['skills', false],
    ]);
  });

  it('marks a step done by what the profile holds', () => {
    const steps = setupSteps({
      aboutMe: 'Painter based in Valparaíso',
      card: { ...EMPTY_FORM_CARD, fullName: 'Robin Sample', links: [{ label: 'GitHub', url: 'https://github.com/robin' }] },
      library: EMPTY_DOCUMENT_LIBRARY,
      skills: 2,
    });

    expect(steps.filter((step) => step.done).map((step) => step.id)).toEqual(['background', 'links', 'form', 'skills']);
  });
});
