import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ModelChoice, PageCapture, UserContext } from '@sabiobra/contracts';
import { ResultCache } from '@sabiobra/core';
import { generateFor } from '@sabiobra/llm';
import { checkFit, type FitStages } from './check-fit';
import { buildProviders } from './providers';

// Network locality (PROJECT.md §15.2, ADR 0002): every request of a run goes only to the
// providers the user chose for its steps. Runs the real providers over a recording fetch.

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

/** Answers like each provider's API and records every URL it was asked for. */
function recordingFetch() {
  return vi.fn(async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = String(input instanceof Request ? input.url : input);
    const body = JSON.parse(String(init?.body)) as Record<string, any>;
    if (url.startsWith('http://127.0.0.1:11434/')) {
      return json({ message: { content: answerFor(body.format) }, done: true, done_reason: 'stop' });
    }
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
    if (url.startsWith('https://openrouter.ai/')) {
      return json({
        choices: [{ message: { content: answerFor(body.response_format.json_schema.schema) }, finish_reason: 'stop' }],
      });
    }
    throw new TypeError(`Unexpected request to ${url}`);
  });
}

function stages(): FitStages {
  return { extraction: new ResultCache(5), eligibility: new ResultCache(5), matches: new ResultCache(5), criteria: new ResultCache(5) };
}

async function hostsOfRun(models: Record<'extract' | 'match' | 'criteria', ModelChoice>): Promise<string[]> {
  const fetchSpy = recordingFetch();
  vi.stubGlobal('fetch', fetchSpy);
  const providers = buildProviders(providerSettings);
  await checkFit(
    (choice) => generateFor(choice, providers),
    stages(),
    {
      capture,
      models: {
        'job-analyzer.extract': models.extract,
        'job-analyzer.match': models.match,
        'job-analyzer.criteria': models.criteria,
      },
      context,
      runInstruction: '',
    },
    new AbortController().signal,
    () => {},
  );
  return fetchSpy.mock.calls.map(([input]) => new URL(String(input instanceof Request ? input.url : input)).host);
}

const local: ModelChoice = { provider: 'ollama', model: 'qwen3:8b' };
const claude: ModelChoice = { provider: 'anthropic', model: 'claude-sonnet-5-5' };
const compat: ModelChoice = { provider: 'openai-compatible', model: 'gpt-5-mini' };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('network locality', () => {
  it('contacts only local Ollama when every step is local, even with cloud providers configured', async () => {
    const hosts = await hostsOfRun({ extract: local, match: local, criteria: local });

    expect(hosts).toEqual(['127.0.0.1:11434', '127.0.0.1:11434', '127.0.0.1:11434', '127.0.0.1:11434']);
  });

  it('sends each step only to the provider chosen for it', async () => {
    const hosts = await hostsOfRun({ extract: local, match: claude, criteria: compat });

    // The eligibility check runs on the criteria model.
    expect(hosts).toEqual(['127.0.0.1:11434', 'openrouter.ai', 'openrouter.ai', 'api.anthropic.com']);
  });
});
