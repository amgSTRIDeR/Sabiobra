import { describe, expect, it } from 'vitest';
import type { ModelChoice } from '@sabiobra/contracts';
import { CLAUDE_MODEL_SUGGESTIONS, modelAdvice } from './model-advice';

const claude = (model: string, effort?: ModelChoice['effort']): ModelChoice => ({
  provider: 'anthropic',
  model,
  ...(effort === undefined ? {} : { effort }),
});

describe('modelAdvice', () => {
  it('confirms the recommended choice: Claude Haiku 5.5 with low effort', () => {
    expect(modelAdvice(claude('claude-haiku-5-5', 'low'))).toEqual([
      { tone: 'recommended', text: expect.stringMatching(/recommended/i) },
    ]);
  });

  it.each([
    ['claude-sonnet-5-5', /20× the price/],
    ['claude-opus-5-5', /40× the price/],
  ])('warns that %s costs more with no measured gain', (model, price) => {
    expect(modelAdvice(claude(model, 'low'))).toEqual([{ tone: 'costly', text: expect.stringMatching(price) }]);
  });

  it('warns that high effort pays for thinking this step does not need', () => {
    expect(modelAdvice(claude('claude-haiku-5-5', 'high'))).toEqual([
      { tone: 'costly', text: expect.stringMatching(/thinking is billed as output/i) },
    ]);
  });

  it.each([
    ['claude-haiku-5-5', /medium/],
    ['claude-sonnet-5-5', /high/],
  ])('names the effort %s uses by default and suggests low', (model, level) => {
    expect(modelAdvice(claude(model))).toContainEqual({ tone: 'note', text: expect.stringMatching(level) });
  });

  it('gives both warnings for an expensive model at high effort', () => {
    expect(modelAdvice(claude('claude-opus-5-5', 'high')).map((advice) => advice.tone)).toEqual(['costly', 'costly']);
  });

  it.each([
    ['a local model', { provider: 'ollama', model: 'qwen3:8b' } as ModelChoice],
    ['an OpenAI-compatible model', { provider: 'openai-compatible', model: 'gpt-5-mini' } as ModelChoice],
    ['a Claude model without a known price', claude('claude-future-9', 'low')],
  ])('gives no advice for %s', (_case, choice) => {
    expect(modelAdvice(choice)).toEqual([]);
  });
});

describe('CLAUDE_MODEL_SUGGESTIONS', () => {
  it('lists the cheapest model first and marks it as recommended', () => {
    expect(CLAUDE_MODEL_SUGGESTIONS.map((suggestion) => suggestion.model)).toEqual([
      'claude-haiku-5-5',
      'claude-sonnet-5-5',
      'claude-opus-5-5',
    ]);
    expect(CLAUDE_MODEL_SUGGESTIONS[0]?.label).toMatch(/recommended/i);
  });
});
