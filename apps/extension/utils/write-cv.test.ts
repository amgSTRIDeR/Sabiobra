import { describe, expect, it, vi } from 'vitest';
import { RECOMMENDED_RULES } from '@sabiobra/contracts';
import type {
  CvDocument,
  DocumentLibrary,
  GenerateRequest,
  GenerateResult,
  LibraryFile,
  ModelChoice,
  Skill,
} from '@sabiobra/contracts';
import { ResultCache } from '@sabiobra/core';
import type { TailoredCv } from '@sabiobra/cv-builder';
import type { JobExtraction } from '@sabiobra/job-analyzer';
import { cvKey, cvRunKey, cvSkipReason, writeCv, type CvInput } from './write-cv';

const haiku: ModelChoice = { provider: 'anthropic', model: 'claude-haiku-5-5' };

/** A synthetic CV: no real person (PROJECT.md §14.4). */
function cvDocument(headline: string, skills: string): CvDocument {
  return {
    version: 1,
    header: { name: 'Jordan Rivera', lines: [[{ text: headline }]] },
    sections: [{ heading: 'SKILLS', blocks: [{ kind: 'paragraph', runs: [{ text: skills }] }] }],
  };
}

const ID = {
  backend: '00000000-0000-4000-8000-000000000001',
  frontend: '00000000-0000-4000-8000-000000000002',
  angular: '00000000-0000-4000-8000-000000000003',
  letter: '00000000-0000-4000-8000-000000000004',
  other: '00000000-0000-4000-8000-000000000005',
};

const cvFile = (id: string, fileName: string, document: CvDocument) =>
  ({ id, kind: 'cv', fileName, document, style: {} }) as unknown as LibraryFile;

const library: DocumentLibrary = {
  version: 3,
  files: [
    cvFile(ID.backend, 'Backend_CV.pdf', cvDocument('Backend Engineer', 'Python, Django, PostgreSQL')),
    cvFile(ID.frontend, 'Frontend_CV.pdf', cvDocument('Frontend Engineer', 'TypeScript, React, CSS')),
    cvFile(ID.angular, 'Angular_CV.pdf', cvDocument('Frontend Engineer', 'TypeScript, Angular, CSS')),
    { id: ID.letter, kind: 'letter', fileName: 'Letter.pdf' } as unknown as LibraryFile,
    cvFile(ID.other, 'Other_CV.pdf', cvDocument('React Engineer', 'React, TypeScript, React Native')),
  ],
};

const skill: Skill = {
  id: '00000000-0000-4000-8000-0000000000aa',
  name: 'CV for this job',
  capabilities: ['analyze', 'cv'],
  fileIds: [ID.backend, ID.letter, ID.frontend],
  instruction: 'Keep it to one page.',
  stopWhenNotFit: true,
  templateId: 'cv-for-job',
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
  requirements: [
    { text: 'React', importance: 'required', category: 'skill', sourceBlockIds: ['b2'] },
    { text: 'TypeScript', importance: 'required', category: 'skill', sourceBlockIds: ['b2'] },
  ],
};

const input: CvInput = { skill, library, extraction, aboutMe: 'Built React apps.', model: haiku, fileId: null };

function answering(content: unknown) {
  return vi.fn(
    async (_request: GenerateRequest, _signal: AbortSignal): Promise<GenerateResult> => ({
      content: JSON.stringify(content),
      finishReason: 'stop',
      usage: { promptTokens: 1200, outputTokens: 300, totalDurationMs: null, cacheReadTokens: 1000 },
    }),
  );
}

const signal = new AbortController().signal;
const sent = (generate: ReturnType<typeof answering>) =>
  generate.mock.calls[0]![0].messages.map((message) => message.content).join('');

describe('writeCv', () => {
  it("tailors the skill's CV that overlaps the job most, and reports its tokens", async () => {
    const generate = answering({ operations: [{ op: 'replace', id: 'headline', text: 'Frontend Engineer (React)' }] });
    const { outcome, usage } = await writeCv(generate, new ResultCache<TailoredCv>(5), input, signal);

    expect(outcome).toMatchObject({ status: 'written', fileId: ID.frontend, fileName: 'Frontend_CV.pdf', pickedBy: 'overlap' });
    expect(outcome.choices).toEqual([
      { id: ID.backend, fileName: 'Backend_CV.pdf' },
      { id: ID.frontend, fileName: 'Frontend_CV.pdf' },
    ]);
    expect(outcome.tailored.document.header.lines[0]).toEqual([{ text: 'Frontend Engineer (React)' }]);
    expect(outcome.changes.headline).not.toBeNull();
    expect(outcome.changes.removed).toBe(0);
    expect(outcome.violations).toEqual([]);
    const frontend = library.files.find((file) => file.id === ID.frontend);
    expect(outcome.style).toEqual(frontend?.kind === 'cv' ? frontend.style : undefined);
    // The base the user's edits are checked against before the download.
    expect(outcome.base).toEqual(frontend?.kind === 'cv' ? frontend.document : undefined);
    expect(sent(generate)).toContain('TypeScript, React, CSS');
    expect(sent(generate)).toContain('Keep it to one page.');
    expect(sent(generate)).toContain('Built React apps.');
    expect(usage).toMatchObject({
      stage: 'tailor',
      model: haiku,
      requests: 1,
      reused: false,
      inputTokens: 1200,
      outputTokens: 300,
    });
  });

  it('puts the job title as the headline when the skill asks, whatever the model wrote', async () => {
    const generate = answering({ operations: [{ op: 'replace', id: 'headline', text: 'Frontend Engineer (React)' }] });
    const titled = { ...input, skill: { ...skill, headlineFromJob: true } };
    const { outcome } = await writeCv(generate, new ResultCache<TailoredCv>(5), titled, signal);

    expect(outcome.tailored.document.header.lines[0]).toEqual([{ text: 'Frontend Engineer' }]);
    expect(outcome.changes.headline).not.toBeNull();
    expect(outcome.headlineMissing).toBe(false);
    // The model is told the app sets the headline, so it spends nothing on one.
    expect(sent(generate)).toContain('The app sets the headline itself');
    expect(cvKey(titled)).not.toBe(cvKey(input));
  });

  it('says so when the CV has no headline to put the job title in', async () => {
    const noHeadline = cvDocument('', 'TypeScript, React, CSS');
    noHeadline.header.lines = [];
    const only = { ...library, files: [cvFile(ID.frontend, 'Frontend_CV.pdf', noHeadline)] };
    const titled = { ...input, library: only, skill: { ...skill, headlineFromJob: true } };
    const { outcome } = await writeCv(answering({ operations: [] }), new ResultCache<TailoredCv>(5), titled, signal);

    expect(outcome.headlineMissing).toBe(true);
    expect(outcome.tailored.document.header.lines).toEqual([]);
  });

  // ADR 0007: the recommended rules come from the skill.
  it('sends the rules the skill keeps on and leaves out one it switched off', async () => {
    const kept = answering({ operations: [] });
    await writeCv(kept, new ResultCache<TailoredCv>(5), input, signal);
    const off = answering({ operations: [] });
    const loose = { ...input, skill: { ...skill, rules: { ...RECOMMENDED_RULES, keepLength: false } } };
    await writeCv(off, new ResultCache<TailoredCv>(5), loose, signal);

    expect(sent(kept)).toContain('no longer than the text it replaces');
    expect(sent(off)).not.toContain('no longer than the text it replaces');
  });

  it('blocks the download for changed facts only while the skill keeps the facts', async () => {
    const generate = answering({ operations: [] });
    const { outcome } = await writeCv(generate, new ResultCache<TailoredCv>(5), input, signal);
    const open = { ...input, skill: { ...skill, rules: { ...RECOMMENDED_RULES, keepFacts: false } } };
    const { outcome: openOutcome } = await writeCv(generate, new ResultCache<TailoredCv>(5), open, signal);

    expect(outcome.factsLocked).toBe(true);
    expect(openOutcome.factsLocked).toBe(false);
  });

  it('takes the first of the close CVs when none leads clearly', async () => {
    const close = { ...skill, fileIds: [ID.angular, ID.frontend] };
    const job = { ...extraction, requirements: [extraction.requirements[1]!] };
    const { outcome } = await writeCv(
      answering({ operations: [] }),
      new ResultCache<TailoredCv>(5),
      { ...input, skill: close, extraction: job },
      signal,
    );
    expect(outcome).toMatchObject({ fileId: ID.angular, pickedBy: 'close' });
  });

  it('takes the only CV without comparing', async () => {
    const only = { ...skill, fileIds: [ID.backend] };
    const { outcome } = await writeCv(
      answering({ operations: [] }),
      new ResultCache<TailoredCv>(5),
      { ...input, skill: only },
      signal,
    );
    expect(outcome).toMatchObject({ fileId: ID.backend, pickedBy: 'only' });
  });

  it('tailors the CV the user chose instead', async () => {
    const generate = answering({ operations: [] });
    const { outcome } = await writeCv(generate, new ResultCache<TailoredCv>(5), { ...input, fileId: ID.backend }, signal);
    expect(outcome).toMatchObject({ fileId: ID.backend, pickedBy: 'user' });
    expect(sent(generate)).toContain('Python, Django, PostgreSQL');
  });

  it('refuses a chosen file that is not a CV of the skill', async () => {
    const run = writeCv(answering({ operations: [] }), new ResultCache<TailoredCv>(5), { ...input, fileId: ID.other }, signal);
    await expect(run).rejects.toThrow(/not a CV of this skill/);
  });

  it('reuses a tailoring from earlier in the session', async () => {
    const cache = new ResultCache<TailoredCv>(5);
    const generate = answering({ operations: [] });
    await writeCv(generate, cache, input, signal);
    const again = await writeCv(generate, cache, input, signal);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(again.usage).toMatchObject({ reused: true, requests: 0 });
  });
});

describe('cvKey', () => {
  it('changes with the chosen file, the instruction, About me, the rules, the model and the job', () => {
    const key = cvKey(input);
    expect(cvKey({ ...input })).toBe(key);
    expect(cvKey({ ...input, fileId: ID.backend })).not.toBe(key);
    expect(cvKey({ ...input, skill: { ...skill, instruction: 'Other' } })).not.toBe(key);
    expect(cvKey({ ...input, aboutMe: 'Other' })).not.toBe(key);
    expect(cvKey({ ...input, skill: { ...skill, rules: { ...RECOMMENDED_RULES, keepFacts: false } } })).not.toBe(key);
    expect(cvKey({ ...input, model: { ...haiku, effort: 'low' } })).not.toBe(key);
    expect(cvKey({ ...input, extraction: { ...extraction, requirements: [] } })).not.toBe(key);
  });

  it('changes when a CV of the skill is replaced in the library', () => {
    const replaced = {
      ...library,
      files: library.files.map((file) =>
        file.id === ID.backend ? cvFile(ID.backend, 'Backend_CV.pdf', cvDocument('Backend Engineer', 'Go')) : file,
      ),
    };
    expect(cvKey({ ...input, library: replaced })).not.toBe(cvKey(input));
  });
});

describe('cvSkipReason', () => {
  it('stops the CV when the job is not a fit and the skill says to stop', () => {
    expect(cvSkipReason(skill, 'not_a_fit')).toMatch(/not a fit/);
  });

  it('writes the CV otherwise', () => {
    expect(cvSkipReason(skill, 'check_first')).toBeNull();
    expect(cvSkipReason(skill, null)).toBeNull();
    expect(cvSkipReason({ ...skill, stopWhenNotFit: false }, 'not_a_fit')).toBeNull();
  });
});

describe('cvRunKey', () => {
  const run = { skill, library, aboutMe: 'Built React apps.', model: haiku, fileId: null };

  it('extends the key of the analysis with what the CV depends on besides the job', () => {
    const key = cvRunKey('fit-key', run);
    expect(cvRunKey('fit-key', { ...run })).toBe(key);
    expect(cvRunKey('other-page', run)).not.toBe(key);
    expect(cvRunKey('fit-key', { ...run, fileId: ID.backend })).not.toBe(key);
    expect(cvRunKey('fit-key', { ...run, skill: { ...skill, stopWhenNotFit: false } })).not.toBe(key);
    expect(cvRunKey('fit-key', { ...run, aboutMe: 'Other' })).not.toBe(key);
    // With it on the model leaves the headline and code sets it: another run.
    expect(cvRunKey('fit-key', { ...run, skill: { ...skill, headlineFromJob: true } })).not.toBe(key);
    expect(cvRunKey('fit-key', { ...run, skill: { ...skill, rules: { ...RECOMMENDED_RULES, onlySupported: false } } })).not.toBe(
      key,
    );
  });
});
