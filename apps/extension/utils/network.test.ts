import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ModelChoice, PageCapture, UserContext } from '@sabiobra/contracts';
import { ResultCache } from '@sabiobra/core';
import { generateFor } from '@sabiobra/llm';
import { checkFit, type FitStages } from './check-fit';
import { stepModels } from './model-setting';
import { buildProviders } from './providers';

// Network isolation (PROJECT.md §15.2, ADR 0004): every request of a run goes only to the Claude
// API, even when settings of a provider the extension no longer offers are still stored. Runs the
// real providers over a recording fetch.

const capture: PageCapture = {
  url: 'https://jobs.example.com/1',
  title: 'Backend Engineer',
  language: 'en',
  blocks: [
    { id: 'b1', kind: 'heading', text: 'Backend Engineer' },
    { id: 'b2', kind: 'text', text: 'Remote, US only' },
    { id: 'b3', kind: 'list-item', text: '5+ years of TypeScript' },
  ],
  truncated: false,
  selectedBlockIds: [],
};

const context: UserContext = {
  version: 1,
  aboutMe: 'Location: Montevideo, Uruguay.\nProgramming: TypeScript, 4 years.',
  criteria: [{ text: 'Remote work from Uruguay', importance: 'dealbreaker' }],
  defaultRunInstruction: '',
};

const ANSWERS = {
  extract: {
    title: { text: 'Backend Engineer', sourceBlockIds: ['b1'] },
    company: null,
    workMode: { modes: ['remote'], sourceBlockIds: ['b2'] },
    location: { text: 'Remote, US only', sourceBlockIds: ['b2'] },
    employmentType: null,
    schedule: null,
    salary: null,
    eligibility: [{ kind: 'hiring_location', text: 'US only', sourceBlockIds: ['b2'] }],
    requirements: [{ text: '5+ years of TypeScript', importance: 'required', category: 'experience', sourceBlockIds: ['b3'] }],
  },
  matches: { matches: [{ id: 'r1', status: 'partial', factIds: ['f2'] }] },
  eligibility: { checks: [{ id: 'e1', status: 'meets', factIds: ['f1'] }] },
  // Met, so that no step is skipped.
  criterion: { status: 'met', sources: ['eligibility'], quote: '', reason: 'Not stated.' },
};

const providerSettings = {
  anthropic: { apiKey: 'sk-ant-test' },
  openaiCompatible: { baseUrl: 'https://openrouter.ai/api/v1', apiKey: 'sk-test' },
};

function answerFor(schema: unknown): string {
  const fields = Object.keys((schema as { properties: object }).properties);
  const stage = fields.includes('matches')
    ? 'matches'
    : fields.includes('checks')
      ? 'eligibility'
      : fields.includes('quote')
        ? 'criterion'
        : 'extract';
  return JSON.stringify(ANSWERS[stage]);
}

function json(body: unknown): Response {
  return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
}

/** Answers like the Claude API and records every URL it was asked for; any other host fails. */
function recordingFetch() {
  return vi.fn(async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = String(input instanceof Request ? input.url : input);
    const body = JSON.parse(String(init?.body)) as { model: string; output_config: { format: { schema: unknown } } };
    if (url.startsWith('https://api.anthropic.com/')) {
      return json({
        id: 'msg',
        type: 'message',
        role: 'assistant',
        model: body.model,
        content: [{ type: 'text', text: answerFor(body.output_config.format.schema) }],
        stop_reason: 'end_turn',
        stop_sequence: null,
        usage: { input_tokens: 1, output_tokens: 1 },
      });
    }
    throw new TypeError(`Unexpected request to ${url}`);
  });
}

function stages(): FitStages {
  return {
    extraction: new ResultCache(5),
    eligibility: new ResultCache(5),
    matches: new ResultCache(5),
    criteria: new ResultCache(5),
  };
}

async function hostsOfRun(model: ModelChoice): Promise<string[]> {
  const fetchSpy = recordingFetch();
  vi.stubGlobal('fetch', fetchSpy);
  const providers = buildProviders(providerSettings);
  await checkFit(
    (choice) => generateFor(choice, providers),
    stages(),
    { capture, models: stepModels(model), context, runInstruction: '' },
    new AbortController().signal,
    () => {},
  );
  return fetchSpy.mock.calls.map(([input]) => new URL(String(input instanceof Request ? input.url : input)).host);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('network isolation', () => {
  it('sends every step only to the Claude API', async () => {
    const hosts = await hostsOfRun({ provider: 'anthropic', model: 'claude-haiku-5-5' });

    expect(hosts).toEqual(['api.anthropic.com', 'api.anthropic.com', 'api.anthropic.com', 'api.anthropic.com']);
  });

  it('contacts nothing for a stored provider the extension does not offer', async () => {
    await expect(hostsOfRun({ provider: 'openai-compatible', model: 'gpt-5-mini' })).rejects.toMatchObject({
      code: 'PROVIDER_AUTH_FAILED',
    });
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });
});
