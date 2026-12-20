import { describe, expect, it } from 'vitest';
import type { TabResult } from './analysis-cache';
import { contextAge, currentJobOf, jobParts, loadCurrentJob, saveCurrentJob, updateCurrentJob, jobForForm } from './current-job';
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
      blocks: [{ id: 'b1', text: 'Senior Frontend Engineer at Northwind' }],
      selectedBlockIds: ['b1'],
      truncated: false,
    } as unknown as TabResult['capture'],
    cvDraft: null,
    letterDraft: null,
    textDraft: null,
    durationMs: 1200,
  };
}

const NOW = new Date('2026-12-20T10:00:00Z');

describe('currentJobOf', () => {
  it('names the job by its title and company, and keeps where it was read', () => {
    const job = currentJobOf(NOW, tabResult());

    expect(job).toMatchObject({
      version: 2,
      savedAt: '2026-12-20T10:00:00.000Z',
      label: 'Senior Frontend Engineer · Northwind',
      url: 'https://careers.northwind.example/jobs/1',
    });
    expect(job.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(job.result.durationMs).toBeNull();
  });

  // PROJECT.md §13: page snapshots are not stored; the context outlives the browser session.
  it('keeps where the page was, but not its text', () => {
    const { capture } = currentJobOf(NOW, tabResult()).result;

    expect(capture).toMatchObject({ url: 'https://careers.northwind.example/jobs/1', title: 'Jobs at Northwind' });
    expect(capture.blocks).toEqual([]);
    expect(capture.selectedBlockIds).toEqual([]);
  });

  it('falls back to the page title when the job names neither', () => {
    const job = currentJobOf(NOW, tabResult({ extraction: { title: null, company: null, requirements: [] } } as never));
    expect(job.label).toBe('Jobs at Northwind');
  });
});

describe('jobParts', () => {
  it('lists the parts the skill made, not the skipped ones', () => {
    const job = currentJobOf(
      NOW,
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
    const job = currentJobOf(NOW, tabResult());

    await saveCurrentJob(storage, job);
    await expect(loadCurrentJob(storage)).resolves.toEqual(job);

    await saveCurrentJob(storage, null);
    await expect(loadCurrentJob(storage)).resolves.toBeNull();
  });

  it('drops a value it cannot read', async () => {
    const older = { ...currentJobOf(NOW, tabResult()), version: 1, savedAt: undefined };
    for (const value of [42, { version: 2 }, { version: 2, id: 'x', label: 'L', url: 'u' }, older]) {
      await expect(loadCurrentJob(memoryStorage({ 'profile.lastContext': value }))).resolves.toBeNull();
    }
  });
});

describe('updateCurrentJob', () => {
  it('changes the job it names and no other', async () => {
    const storage = memoryStorage();
    const job = currentJobOf(NOW, tabResult());
    await saveCurrentJob(storage, job);

    await updateCurrentJob(storage, 'another-id', (result) => ({ ...result, textDraft: 'lost' }));
    await updateCurrentJob(storage, job.id, (result) => ({ ...result, textDraft: 'kept' }));

    await expect(loadCurrentJob(storage)).resolves.toMatchObject({ id: job.id, result: { textDraft: 'kept' } });
  });
});

describe('jobForForm', () => {
  it('gives the model the title, the company and the requirements of the job', () => {
    const job = currentJobOf(
      NOW,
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

describe('contextAge', () => {
  const ago = (ms: number) => contextAge(new Date(NOW.getTime() - ms).toISOString(), NOW);
  const minute = 60_000;

  it('says how long ago the context was saved', () => {
    expect(ago(20_000)).toBe('just now');
    expect(ago(5 * minute)).toBe('5 min ago');
    expect(ago(3 * 60 * minute)).toBe('3 h ago');
    expect(ago(30 * 60 * minute)).toBe('yesterday');
    expect(ago(5 * 24 * 60 * minute)).toBe('5 days ago');
  });

  it('reads a time ahead of the clock as just now', () => {
    expect(ago(-5 * minute)).toBe('just now');
  });
});
