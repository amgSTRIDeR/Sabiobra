import { describe, expect, it } from 'vitest';
import type { ModelChoice } from '@sabiobra/contracts';
import { CLAUDE_MODEL_SUGGESTIONS, modelAdvice } from './model-advice';

const claude = (model: string): ModelChoice => ({ provider: 'anthropic', model });

describe('modelAdvice', () => {
  it('confirms the recommended choice: Claude Haiku 5.5', () => {
    expect(modelAdvice(claude('claude-haiku-5-5'))).toEqual([
      { tone: 'recommended', text: expect.stringMatching(/recommended/i) },
    ]);
  });

  it.each([
    ['claude-sonnet-5-5', /20× the price/],
    ['claude-opus-5-5', /40× the price/],
  ])('warns that %s costs more with no measured gain', (model, price) => {
    expect(modelAdvice(claude(model))).toEqual([{ tone: 'costly', text: expect.stringMatching(price) }]);
  });

  it.each([
    ['an OpenAI-compatible model', { provider: 'openai-compatible', model: 'gpt-5-mini' } as ModelChoice],
    ['a Claude model without a known price', claude('claude-future-9')],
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
