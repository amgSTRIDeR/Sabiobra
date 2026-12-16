import { describe, expect, it } from 'vitest';
import { setupStatus } from './setup-status';

const model = { provider: 'anthropic', model: 'claude-haiku-5-5' } as const;
const providers = { anthropic: { apiKey: 'sk-ant-test' } };

describe('setupStatus', () => {
  it('is ready with a key and a model, with the models of every step', () => {
    const status = setupStatus(model, providers);

    expect(status.ready).toBe(true);
    expect(status.ready && status.models['job-analyzer.extract']).toEqual({ ...model, effort: 'low' });
  });

  it.each([
    ['no key', model, {}, 'Add your Claude API key in settings to run skills.'],
    ['no model', null, providers, 'Choose a model in settings to run skills.'],
    ['neither', null, {}, 'Add your Claude API key and choose a model in settings to run skills.'],
  ] as const)('names what is missing with %s', (_case, chosen, saved, message) => {
    expect(setupStatus(chosen, saved)).toEqual({ ready: false, message });
  });
});
