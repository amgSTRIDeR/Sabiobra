import { describe, expect, it } from 'vitest';
import type { TabResult } from './analysis-cache';
import { currentJobOf, jobParts, loadCurrentJob, saveCurrentJob, updateCurrentJob, jobForForm } from './current-job';
import type { SettingsStorage } from './model-setting';

function memoryStorage(initial: Record<string, unknown> = {}): SettingsStorage & { data: Record<string, unknown> } {
  const data = { ...initial };
  return {
    data,
    get: async (keys) => Object.fromEntries((Array.isArray(keys) ? keys : [keys]).map((key) => [key, data[key]])),
    set: async (items) => {
      Object.assign(data, items);
    },
  };
}

/** Synthetic data: no real person or company (PROJECT.md §14.4). */
function tabResult(overrides: Partial<TabResult['result']> = {}): TabResult {
  return {
    skill: null,
    result: {
      kind: 'extraction',
      extraction: { title: { text: 'Senior Frontend Engineer' }, company: { text: 'Northwind' }, requirements: [] },
      usage: [],
      cv: null,
      letter: null,
      text: null,
      ...overrides,
    } as unknown as TabResult['result'],
    scope: 'page',
    capture: {
      url: 'https://careers.northwind.example/jobs/1',
      title: 'Jobs at Northwind',
      blocks: [],
    } as unknown as TabResult['capture'],
    cvDraft: null,
    letterDraft: null,
    textDraft: null,
    durationMs: 1200,
  };
}

describe('currentJobOf', () => {
  it('names the job by its title and company, and keeps where it was read', () => {
    const job = currentJobOf(tabResult());

    expect(job).toMatchObject({
      version: 1,
      label: 'Senior Frontend Engineer · Northwind',
      url: 'https://careers.northwind.example/jobs/1',
    });
    expect(job.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(job.result.durationMs).toBeNull();
  });

  it('falls back to the page title when the job names neither', () => {
    const job = currentJobOf(tabResult({ extraction: { title: null, company: null, requirements: [] } } as never));
    expect(job.label).toBe('Jobs at Northwind');
  });
});

describe('jobParts', () => {
  it('lists the parts the skill made, not the skipped ones', () => {
    const job = currentJobOf(
      tabResult({
        cv: { status: 'written' },
        letter: { status: 'skipped', reason: 'Not a fit' },
        text: { status: 'written' },
      } as never),
    );
    expect(jobParts(job)).toEqual(['CV', 'text']);
  });
});

describe('current job storage', () => {
  it('round-trips the job and clears it', async () => {
    const storage = memoryStorage();
    const job = currentJobOf(tabResult());

    await saveCurrentJob(storage, job);
    await expect(loadCurrentJob(storage)).resolves.toEqual(job);

    await saveCurrentJob(storage, null);
    await expect(loadCurrentJob(storage)).resolves.toBeNull();
  });

  it('drops a value it cannot read', async () => {
    for (const value of [42, { version: 2 }, { version: 1, id: 'x', label: 'L', url: 'u' }]) {
      await expect(loadCurrentJob(memoryStorage({ 'session.currentJob': value }))).resolves.toBeNull();
    }
  });
});

describe('updateCurrentJob', () => {
  it('changes the job it names and no other', async () => {
    const storage = memoryStorage();
    const job = currentJobOf(tabResult());
    await saveCurrentJob(storage, job);

    await updateCurrentJob(storage, 'another-id', (result) => ({ ...result, textDraft: 'lost' }));
    await updateCurrentJob(storage, job.id, (result) => ({ ...result, textDraft: 'kept' }));

    await expect(loadCurrentJob(storage)).resolves.toMatchObject({ id: job.id, result: { textDraft: 'kept' } });
  });
});

describe('jobForForm', () => {
  it('gives the model the title, the company and the requirements of the job', () => {
    const job = currentJobOf(
      tabResult({
        extraction: {
          title: { text: 'Senior Frontend Engineer' },
          company: { text: 'Northwind' },
          requirements: [{ text: 'React', importance: 'required', sourceBlockIds: ['b3'] }],
        },
      } as never),
    );

    expect(jobForForm(job)).toEqual({
      title: 'Senior Frontend Engineer',
      company: 'Northwind',
      requirements: [{ text: 'React', importance: 'required' }],
    });
  });
});
