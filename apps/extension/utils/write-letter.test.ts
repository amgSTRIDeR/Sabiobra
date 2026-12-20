import { describe, expect, it, vi } from 'vitest';
import { EMPTY_FORM_CARD, RECOMMENDED_RULES } from '@sabiobra/contracts';
import type {
  DocumentLibrary,
  GenerateRequest,
  GenerateResult,
  LibraryFile,
  ModelChoice,
  PageCapture,
  Skill,
} from '@sabiobra/contracts';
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
  letterTextId: null,
  readPage: false,
  rules: RECOMMENDED_RULES,
  criteria: [],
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

const capture: PageCapture = {
  url: 'https://jobs.example.com/1',
  title: 'Frontend Engineer',
  language: 'en',
  blocks: [{ id: 'b2', kind: 'text', text: 'Brightloop makes budgeting tools for students.' }],
  truncated: false,
  selectedBlockIds: [],
};

const input: LetterRunInput = {
  skill,
  library,
  extraction,
  capture,
  aboutMe: 'Built React apps.\nLives in Lisbon.',
  model: haiku,
  today: '2026-12-17',
  card: { ...EMPTY_FORM_CARD, fullName: 'Jordan Rivera', city: 'Lisbon' },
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

    expect(outcome).toMatchObject({
      status: 'written',
      source: { kind: 'letter', fileName: 'Letter A.pdf', style },
      factsOpen: false,
    });
    expect(outcome.written.document.header).toEqual({ name: 'Jordan Rivera', lines: [[{ text: 'Lisbon' }]] });
    expect(outcome.written.facts).toEqual([{ id: 'f1', text: 'Built React apps.' }]);
    expect(sent(generate)).toContain('Mention that I can start in March.');
    expect(sent(generate)).toContain('Dear team,');
    expect(sent(generate)).toContain('"today":"2026-12-17"');
    expect(usage).toMatchObject({ stage: 'letter', model: haiku, requests: 1, reused: false });
  });

  it("writes from the skill's text sample when it has no PDF letter, under the header of the form card", async () => {
    const generate = answering({ paragraphs: [['Dear team,'], ['Best,']], factIds: [] });
    const fromText = { ...input, skill: { ...skill, fileIds: [material.id], letterTextId: material.id } };
    const { outcome } = await writeJobLetter(generate, new ResultCache<WrittenLetter>(5), fromText, signal);

    expect(outcome.source).toEqual({ kind: 'text', fileName: 'notes.txt' });
    expect(outcome.written.document.header).toEqual({ name: 'Jordan Rivera', lines: [[{ text: 'Lisbon' }]] });
    expect(outcome.written.document.paragraphs.at(-1)).toEqual([[{ text: 'Best,' }], [{ text: 'Jordan Rivera' }]]);
    expect(sent(generate)).toContain('"sampleLetter":"x"');
    // The form card never goes to the model.
    expect(sent(generate)).not.toContain('Jordan Rivera');
  });

  it('prefers a PDF letter to a text sample, and writes with no sample when the skill has neither', async () => {
    const both = { ...input, skill: { ...skill, letterTextId: material.id } };
    const pdf = await writeJobLetter(answering({ paragraphs: [['Hi.']], factIds: [] }), new ResultCache(5), both, signal);
    expect(pdf.outcome.source.kind).toBe('letter');

    const generate = answering({ paragraphs: [['Hi.'], ['Best,']], factIds: [] });
    const none = { ...input, skill: { ...skill, fileIds: [material.id] } };
    const { outcome } = await writeJobLetter(generate, new ResultCache<WrittenLetter>(5), none, signal);
    expect(outcome.source).toEqual({ kind: 'none' });
    expect(sent(generate)).not.toContain('sampleLetter');
  });

  it('writes with no sample when the text sample was deleted from the library', async () => {
    const generate = answering({ paragraphs: [['Hi.']], factIds: [] });
    const gone = { ...input, skill: { ...skill, fileIds: [], letterTextId: '00000000-0000-4000-8000-0000000000ff' } };
    const { outcome } = await writeJobLetter(generate, new ResultCache<WrittenLetter>(5), gone, signal);
    expect(outcome.source).toEqual({ kind: 'none' });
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
  const { extraction: _extraction, capture: _capture, ...run } = input;

  it('extends the key of what runs before it with what the letter depends on besides the job', () => {
    const key = letterRunKey('fit-key', run);
    expect(letterRunKey('fit-key', { ...run })).toBe(key);
    expect(letterRunKey('other-page', run)).not.toBe(key);
    expect(letterRunKey('fit-key', { ...run, skill: { ...skill, stopWhenNotFit: false } })).not.toBe(key);
    expect(letterRunKey('fit-key', { ...run, skill: { ...skill, fileIds: [second.id] } })).not.toBe(key);
    expect(letterRunKey('fit-key', { ...run, today: '2026-12-18' })).not.toBe(key);
    expect(letterRunKey('fit-key', { ...run, skill: { ...skill, readPage: !skill.readPage } })).not.toBe(key);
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

describe('letterKey with the base', () => {
  it('changes with the text sample and the header of the form card', () => {
    const fromText = { ...input, skill: { ...skill, fileIds: [], letterTextId: material.id } };
    const key = letterKey(fromText);
    expect(letterKey({ ...fromText, card: { ...EMPTY_FORM_CARD, fullName: 'Sam Okafor' } })).not.toBe(key);
    expect(letterKey({ ...fromText, skill: { ...fromText.skill, letterTextId: null } })).not.toBe(key);
  });
});

describe('writeJobLetter with the page', () => {
  it('sends the page only while the skill reads it, keys on it, and returns the quotes', async () => {
    const quiet = answering({ paragraphs: [['Hi.']], factIds: [] });
    await writeJobLetter(quiet, new ResultCache<WrittenLetter>(5), input, signal);
    expect(sent(quiet)).not.toContain('budgeting tools');

    const reading = { ...input, skill: { ...skill, readPage: true } };
    const other = { ...capture, blocks: [{ id: 'b2', kind: 'text' as const, text: 'Other.' }] };
    expect(letterKey(reading)).not.toBe(letterKey(input));
    expect(letterKey({ ...reading, capture: other })).not.toBe(letterKey(reading));
    expect(letterKey({ ...input, capture: other })).toBe(letterKey(input));

    const generate = answering({ paragraphs: [['Hi.']], factIds: [], pageQuotes: [{ blockId: 'b2', quote: 'budgeting tools' }] });
    const { outcome } = await writeJobLetter(generate, new ResultCache<WrittenLetter>(5), reading, signal);
    expect(sent(generate)).toContain('Brightloop makes budgeting tools for students.');
    expect(outcome.written.pageQuotes).toEqual([{ blockId: 'b2', quote: 'budgeting tools' }]);
  });
});
