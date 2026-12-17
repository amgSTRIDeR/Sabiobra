import { describe, expect, it, vi } from 'vitest';
import { RECOMMENDED_RULES } from '@sabiobra/contracts';
import type { DocumentLibrary, GenerateRequest, GenerateResult, LibraryFile, ModelChoice, Skill } from '@sabiobra/contracts';
import { ResultCache } from '@sabiobra/core';
import type { JobExtraction } from '@sabiobra/job-analyzer';
import type { WrittenLetter } from '@sabiobra/text-writer';
import { letterKey, letterRunKey, letterSkipReason, localDate, writeJobLetter, type LetterRunInput } from './write-letter';

const haiku: ModelChoice = { provider: 'anthropic', model: 'claude-haiku-5-5' };

const style = {} as Extract<LibraryFile, { kind: 'letter' }>['style'];

/** Synthetic data: no real person (PROJECT.md §14.4). */
function letterFile(id: string, fileName: string, greeting: string): LibraryFile {
  return {
    id,
    kind: 'letter',
    fileName,
    document: {
      version: 1,
      header: { name: 'Jordan Rivera', lines: [[{ text: 'Lisbon' }]] },
      paragraphs: [[[{ text: greeting }]], [[{ text: 'Best regards,' }], [{ text: 'Jordan Rivera' }]]],
    },
    style,
  };
}

const first = letterFile('00000000-0000-4000-8000-000000000001', 'Letter A.pdf', 'Dear team,');
const second = letterFile('00000000-0000-4000-8000-000000000002', 'Letter B.pdf', 'Hello,');
const material: LibraryFile = { id: '00000000-0000-4000-8000-000000000003', kind: 'text', fileName: 'notes.txt', text: 'x' };
const library: DocumentLibrary = { version: 3, files: [material, second, first] };

const skill: Skill = {
  id: '00000000-0000-4000-8000-0000000000cc',
  name: 'Cover letter',
  capabilities: ['analyze', 'cover-letter'],
  fileIds: [material.id, first.id, second.id],
  instruction: 'Mention that I can start in March.',
  stopWhenNotFit: true,
  templateId: null,
  rules: RECOMMENDED_RULES,
};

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

const input: LetterRunInput = {
  skill,
  library,
  extraction,
  aboutMe: 'Built React apps.\nLives in Lisbon.',
  model: haiku,
  today: '2026-12-17',
};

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

describe('writeJobLetter', () => {
  it("writes from the skill's first sample letter and keeps its header and design", async () => {
    const generate = answering({ paragraphs: [['Dear team,'], ['I build React apps.']], factIds: ['f1'] });
    const { outcome, usage } = await writeJobLetter(generate, new ResultCache<WrittenLetter>(5), input, signal);

    expect(outcome).toMatchObject({ status: 'written', fileId: first.id, fileName: 'Letter A.pdf', style, factsOpen: false });
    expect(outcome.written.document.header).toEqual({ name: 'Jordan Rivera', lines: [[{ text: 'Lisbon' }]] });
    expect(outcome.written.facts).toEqual([{ id: 'f1', text: 'Built React apps.' }]);
    expect(sent(generate)).toContain('Mention that I can start in March.');
    expect(sent(generate)).toContain('Dear team,');
    expect(sent(generate)).toContain('"today":"2026-12-17"');
    expect(usage).toMatchObject({ stage: 'letter', model: haiku, requests: 1, reused: false });
  });

  it('fails when the skill has no sample letter left', async () => {
    const generate = answering({ paragraphs: [['Hi.']], factIds: [] });
    const without = { ...input, skill: { ...skill, fileIds: [material.id] } };
    await expect(writeJobLetter(generate, new ResultCache<WrittenLetter>(5), without, signal)).rejects.toThrow(/sample letter/);
    expect(generate).not.toHaveBeenCalled();
  });

  it('reuses a letter from earlier in the session', async () => {
    const cache = new ResultCache<WrittenLetter>(5);
    const generate = answering({ paragraphs: [['Hi.']], factIds: [] });
    await writeJobLetter(generate, cache, input, signal);
    const again = await writeJobLetter(generate, cache, input, signal);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(again.usage).toMatchObject({ reused: true, requests: 0 });
  });
});

describe('letterKey', () => {
  it('changes with the sample, the instruction, About me, the rules, the date, the model and the job', () => {
    const key = letterKey(input);
    expect(letterKey({ ...input })).toBe(key);
    expect(letterKey({ ...input, skill: { ...skill, fileIds: [second.id] } })).not.toBe(key);
    expect(letterKey({ ...input, skill: { ...skill, instruction: 'Other' } })).not.toBe(key);
    expect(letterKey({ ...input, aboutMe: 'Other' })).not.toBe(key);
    expect(letterKey({ ...input, skill: { ...skill, rules: { ...RECOMMENDED_RULES, keepLength: false } } })).not.toBe(key);
    expect(letterKey({ ...input, today: '2026-12-18' })).not.toBe(key);
    expect(letterKey({ ...input, model: { ...haiku, effort: 'low' } })).not.toBe(key);
    expect(letterKey({ ...input, extraction: { ...extraction, requirements: [] } })).not.toBe(key);
  });
});

describe('letterRunKey', () => {
  const { extraction: _extraction, ...run } = input;

  it('extends the key of what runs before it with what the letter depends on besides the job', () => {
    const key = letterRunKey('fit-key', run);
    expect(letterRunKey('fit-key', { ...run })).toBe(key);
    expect(letterRunKey('other-page', run)).not.toBe(key);
    expect(letterRunKey('fit-key', { ...run, skill: { ...skill, stopWhenNotFit: false } })).not.toBe(key);
    expect(letterRunKey('fit-key', { ...run, skill: { ...skill, fileIds: [second.id] } })).not.toBe(key);
    expect(letterRunKey('fit-key', { ...run, today: '2026-12-18' })).not.toBe(key);
  });
});

describe('letterSkipReason', () => {
  it('stops the letter when the job is not a fit and the skill says to stop', () => {
    expect(letterSkipReason(skill, 'not_a_fit')).toMatch(/not a fit/);
    expect(letterSkipReason(skill, 'check_first')).toBeNull();
    expect(letterSkipReason({ ...skill, stopWhenNotFit: false }, 'not_a_fit')).toBeNull();
  });
});

describe('localDate', () => {
  it('gives the local calendar date as YYYY-MM-DD', () => {
    expect(localDate(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
    expect(localDate(new Date(2026, 11, 17, 0, 1))).toBe('2026-12-17');
  });
});

describe('writeJobLetter with the facts open', () => {
  it('says so when the skill lets the letter claim what the facts do not show', async () => {
    const generate = answering({ paragraphs: [['Hi.']], factIds: [] });
    const open = { ...input, skill: { ...skill, rules: { ...RECOMMENDED_RULES, onlySupported: false } } };
    const { outcome } = await writeJobLetter(generate, new ResultCache<WrittenLetter>(5), open, signal);
    expect(outcome.factsOpen).toBe(true);
  });
});
