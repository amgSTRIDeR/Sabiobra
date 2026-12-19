import type { FormInspection } from '@sabiobra/contracts';
import { describe, expect, it, vi } from 'vitest';
import { ApprovalError, FillApprovals } from './fill-approval';
import { type FormExecuteScript, FormAccessError, fillTabForm, inspectTabForm, showTabField } from './form-access';

const REVISION = '00000000-0000-4000-8000-000000000001';
const inspection: FormInspection = {
  origin: 'https://jobs.example.com',
  truncated: false,
  fields: [
    {
      id: 'f1',
      kind: 'email',
      label: 'Email',
      name: 'email',
      autocomplete: '',
      placeholder: '',
      required: false,
      maxLength: null,
      options: [],
      filled: false,
      unsupported: null,
    },
  ],
};

function executor(...results: unknown[]) {
  const calls: Array<Parameters<FormExecuteScript>[0]> = [];
  const exec = vi.fn<FormExecuteScript>(async (injection) => {
    calls.push(injection);
    return [{ result: results.shift(), documentId: 'DOC-1', frameId: 0 }];
  });
  return { exec, calls };
}

describe('inspectTabForm', () => {
  it('inspects the top document and binds the result to it', async () => {
    const { exec, calls } = executor({ revision: REVISION, inspection });

    await expect(inspectTabForm(exec, 7)).resolves.toEqual({
      binding: { tabId: 7, frameId: 0, documentId: 'DOC-1', origin: 'https://jobs.example.com', revision: REVISION },
      inspection,
    });
    expect(calls).toEqual([{ target: { tabId: 7 }, files: ['/form-inspect-content.js'] }]);
  });

  it('refuses data that is not an inspection', async () => {
    const { exec } = executor({ revision: REVISION, inspection: { ...inspection, fields: [{ id: 'x' }] } });

    await expect(inspectTabForm(exec, 7)).rejects.toThrow(FormAccessError);
  });

  it('reports a tab it cannot read with a fixed message', async () => {
    const exec = vi.fn<FormExecuteScript>(async () => {
      throw new Error('Cannot access contents of url "https://private.example/token=1"');
    });

    const error = await inspectTabForm(exec, 7).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(FormAccessError);
    expect((error as Error).message).not.toContain('private.example');
  });
});

describe('fillTabForm', () => {
  const binding = { tabId: 7, frameId: 0, documentId: 'DOC-1', origin: 'https://jobs.example.com', revision: REVISION };
  const writes = [{ fieldId: 'f1', value: 'jordan@example.com', overwrite: false }];

  it('sends the approved writes to the inspected document only, and reads the result', async () => {
    const approvals = new FillApprovals();
    const id = approvals.approve(binding, writes);
    const done = { status: 'done', outcomes: [{ fieldId: 'f1', outcome: 'filled' }] };
    const { exec, calls } = executor(undefined, done);

    await expect(fillTabForm(exec, approvals, id, binding)).resolves.toEqual(done);
    const target = { tabId: 7, documentIds: ['DOC-1'] };
    expect(calls[0]).toMatchObject({ target, args: [{ revision: REVISION, writes }] });
    expect(calls[1]).toEqual({ target, files: ['/form-fill-content.js'] });
  });

  it('touches the page only with an approval for it', async () => {
    const approvals = new FillApprovals();
    const id = approvals.approve(binding, writes);
    const { exec } = executor();

    await expect(fillTabForm(exec, approvals, id, { ...binding, documentId: 'DOC-2' })).rejects.toThrow(ApprovalError);
    await expect(fillTabForm(exec, approvals, id, binding)).rejects.toThrow(ApprovalError);
    expect(exec).not.toHaveBeenCalled();
  });

  it('reports a page that went away as changed', async () => {
    const approvals = new FillApprovals();
    const id = approvals.approve(binding, writes);
    const exec = vi.fn<FormExecuteScript>(async () => {
      throw new Error('No document with id DOC-1');
    });

    await expect(fillTabForm(exec, approvals, id, binding)).resolves.toEqual({ status: 'page_changed' });
  });

  it('refuses a result that does not parse', async () => {
    const approvals = new FillApprovals();
    const id = approvals.approve(binding, writes);
    const { exec } = executor(undefined, { status: 'done', outcomes: 'all' });

    await expect(fillTabForm(exec, approvals, id, binding)).rejects.toThrow(FormAccessError);
  });
});

describe('showTabField', () => {
  const binding = { tabId: 7, frameId: 0, documentId: 'DOC-1', origin: 'https://jobs.example.com', revision: REVISION };

  it('asks the inspected document only to show the field, with no approval', async () => {
    const { exec, calls } = executor(undefined, 'shown');

    await expect(showTabField(exec, binding, 'f1')).resolves.toBe('shown');
    const target = { tabId: 7, documentIds: ['DOC-1'] };
    expect(calls[0]).toMatchObject({ target, args: [{ revision: REVISION, fieldId: 'f1' }] });
    expect(calls[1]).toEqual({ target, files: ['/form-show-content.js'] });
  });

  it('reports a page that went away, or an answer it cannot read, as changed', async () => {
    const gone = vi.fn<FormExecuteScript>(async () => {
      throw new Error('No document with id DOC-1');
    });
    await expect(showTabField(gone, binding, 'f1')).resolves.toBe('page_changed');
    await expect(showTabField(executor(undefined, 'scrolled').exec, binding, 'f1')).resolves.toBe('page_changed');
  });
});
