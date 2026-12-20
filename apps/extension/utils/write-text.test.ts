import { describe, expect, it, vi } from 'vitest';
import { RECOMMENDED_RULES } from '@sabiobra/contracts';
import type { GenerateRequest, GenerateResult, ModelChoice, PageCapture, Skill } from '@sabiobra/contracts';
import { ResultCache } from '@sabiobra/core';
import type { JobExtraction } from '@sabiobra/job-analyzer';
import type { WrittenText } from '@sabiobra/text-writer';
import { textKey, textRunKey, textSkipReason, writeJobText, type TextRunInput } from './write-text';

const haiku: ModelChoice = { provider: 'anthropic', model: 'claude-haiku-5-5' };

const skill: Skill = {
  id: '00000000-0000-4000-8000-0000000000bb',
  name: 'Message to the recruiter',
  capabilities: ['analyze', 'text'],
  fileIds: [],
  instruction: 'At most 600 characters.',
  stopWhenNotFit: true,
  templateId: 'recruiter-message',
  letterTextId: null,
  readPage: false,
  rules: RECOMMENDED_RULES,
  criteria: [],
};

/** Synthetic data: no real person (PROJECT.md §14.4). */
const extraction: JobExtraction = {
  title: { text: 'Frontend Engineer', sourceBlockIds: ['b1'] },
  company: { text: 'Brightloop', sourceBlockIds: ['b1'] },
  workMode: null,
  location: null,
  employmentType: null,
  schedule: null,
  salary: null,
  eligibility: [],
  requirements: [{ text: 'React', importance: 'required', category: 'skill', sourceBlockIds: ['b2'] }],
};

const capture: PageCapture = {
  url: 'https://jobs.example.com/1',
  title: 'Frontend Engineer',
  language: 'en',
  blocks: [
    { id: 'b1', kind: 'heading', text: 'Frontend Engineer at Brightloop' },
    { id: 'b2', kind: 'text', text: 'Brightloop makes budgeting tools for students.' },
  ],
  truncated: false,
  selectedBlockIds: [],
};

const input: TextRunInput = { skill, extraction, capture, aboutMe: 'Built React apps.\nLives in Lisbon.', model: haiku };

function answering(content: unknown) {
  return vi.fn(
    async (_request: GenerateRequest, _signal: AbortSignal): Promise<GenerateResult> => ({
      content: JSON.stringify(content),
      finishReason: 'stop',
      usage: { promptTokens: 900, outputTokens: 120, totalDurationMs: null, cacheReadTokens: 700 },
    }),
  );
}

const signal = new AbortController().signal;
const sent = (generate: ReturnType<typeof answering>) =>
  generate.mock.calls[0]![0].messages.map((message) => message.content).join('');

describe('writeJobText', () => {
  it('writes the text for the job under the skill instruction and reports its tokens', async () => {
    const generate = answering({ text: 'Hello, I build React apps. [[link]]', factIds: ['f1'] });
    const { written, usage } = await writeJobText(generate, new ResultCache<WrittenText>(5), input, signal);

    expect(written).toEqual({
      text: 'Hello, I build React apps. [[link]]',
      facts: [{ id: 'f1', text: 'Built React apps.' }],
      placeholders: ['link'],
      pageQuotes: [],
    });
    expect(sent(generate)).toContain('At most 600 characters.');
    expect(sent(generate)).toContain('Frontend Engineer');
    expect(sent(generate)).toContain('Lives in Lisbon.');
    expect(usage).toMatchObject({ stage: 'text', model: haiku, requests: 1, reused: false, inputTokens: 900, outputTokens: 120 });
  });

  it('sends the rule on supported facts only while the skill keeps it on', async () => {
    const kept = answering({ text: 'Hi.', factIds: [] });
    await writeJobText(kept, new ResultCache<WrittenText>(5), input, signal);
    const off = answering({ text: 'Hi.', factIds: [] });
    const loose = { ...input, skill: { ...skill, rules: { ...RECOMMENDED_RULES, onlySupported: false } } };
    await writeJobText(off, new ResultCache<WrittenText>(5), loose, signal);

    expect(sent(kept)).toContain('only what the facts support');
    expect(sent(off)).not.toContain('only what the facts support');
  });

  it('reuses a text from earlier in the session', async () => {
    const cache = new ResultCache<WrittenText>(5);
    const generate = answering({ text: 'Hi.', factIds: [] });
    await writeJobText(generate, cache, input, signal);
    const again = await writeJobText(generate, cache, input, signal);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(again.usage).toMatchObject({ reused: true, requests: 0 });
  });
});

describe('textKey', () => {
  it('changes with the instruction, About me, the rules, the model and the job', () => {
    const key = textKey(input);
    expect(textKey({ ...input })).toBe(key);
    expect(textKey({ ...input, skill: { ...skill, instruction: 'Other' } })).not.toBe(key);
    expect(textKey({ ...input, aboutMe: 'Other' })).not.toBe(key);
    expect(textKey({ ...input, skill: { ...skill, rules: { ...RECOMMENDED_RULES, onlySupported: false } } })).not.toBe(key);
    expect(textKey({ ...input, model: { ...haiku, effort: 'low' } })).not.toBe(key);
    expect(textKey({ ...input, extraction: { ...extraction, requirements: [] } })).not.toBe(key);
    // The page counts only while the skill reads it.
    const other = { ...capture, blocks: [capture.blocks[0]!] };
    expect(textKey({ ...input, capture: other })).toBe(key);
    const reading = { ...input, skill: { ...skill, readPage: true } };
    expect(textKey(reading)).not.toBe(key);
    expect(textKey({ ...reading, capture: other })).not.toBe(textKey(reading));
  });
});

describe('textRunKey', () => {
  const run = { skill, aboutMe: 'Built React apps.', model: haiku };

  it('extends the key of what runs before it with what the text depends on besides the job', () => {
    const key = textRunKey('fit-key', run);
    expect(textRunKey('fit-key', { ...run })).toBe(key);
    expect(textRunKey('other-page', run)).not.toBe(key);
    expect(textRunKey('fit-key', { ...run, skill: { ...skill, stopWhenNotFit: false } })).not.toBe(key);
    expect(textRunKey('fit-key', { ...run, skill: { ...skill, instruction: 'Other' } })).not.toBe(key);
    expect(textRunKey('fit-key', { ...run, aboutMe: 'Other' })).not.toBe(key);
    expect(textRunKey('fit-key', { ...run, model: { ...haiku, effort: 'low' } })).not.toBe(key);
    expect(textRunKey('fit-key', { ...run, skill: { ...skill, readPage: true } })).not.toBe(key);
  });
});

describe('textSkipReason', () => {
  it('stops the text when the job is not a fit and the skill says to stop', () => {
    expect(textSkipReason(skill, 'not_a_fit')).toMatch(/not a fit/);
  });

  it('writes the text otherwise', () => {
    expect(textSkipReason(skill, 'check_first')).toBeNull();
    expect(textSkipReason(skill, null)).toBeNull();
    expect(textSkipReason({ ...skill, stopWhenNotFit: false }, 'not_a_fit')).toBeNull();
  });
});

describe('writeJobText with the facts open', () => {
  it('says whether the skill lets the text claim what the facts do not show', async () => {
    const kept = await writeJobText(answering({ text: 'Hi.', factIds: [] }), new ResultCache<WrittenText>(5), input, signal);
    const open = { ...input, skill: { ...skill, rules: { ...RECOMMENDED_RULES, onlySupported: false } } };
    const loose = await writeJobText(answering({ text: 'Hi.', factIds: [] }), new ResultCache<WrittenText>(5), open, signal);
    expect(kept.factsOpen).toBe(false);
    expect(loose.factsOpen).toBe(true);
  });
});

describe('writeJobText with the page', () => {
  it('sends the page only while the skill reads it, and returns the quotes', async () => {
    const quiet = answering({ text: 'Hello.', factIds: [] });
    await writeJobText(quiet, new ResultCache<WrittenText>(5), input, signal);
    expect(sent(quiet)).not.toContain('budgeting tools');

    const generate = answering({
      text: 'Hello.',
      factIds: [],
      pageQuotes: [{ blockId: 'b2', quote: 'budgeting tools for students' }],
    });
    const reading = { ...input, skill: { ...skill, readPage: true } };
    const { written } = await writeJobText(generate, new ResultCache<WrittenText>(5), reading, signal);
    expect(sent(generate)).toContain('Brightloop makes budgeting tools for students.');
    expect(written.pageQuotes).toEqual([{ blockId: 'b2', quote: 'budgeting tools for students' }]);
  });
});
