import type { FormFillWrite } from '@sabiobra/contracts';
import { describe, expect, it } from 'vitest';
import { ApprovalError, type FillBinding, FillApprovals } from './fill-approval';

const binding: FillBinding = {
  tabId: 7,
  frameId: 0,
  documentId: 'DOC-1',
  origin: 'https://jobs.example.com',
  revision: '00000000-0000-4000-8000-000000000001',
};
const writes: FormFillWrite[] = [{ fieldId: 'f1', value: 'jordan@example.com', overwrite: false }];

describe('FillApprovals', () => {
  it('gives back the approved writes once', () => {
    const approvals = new FillApprovals();
    const id = approvals.approve(binding, writes);

    expect(approvals.consume(id, binding)).toEqual(writes);
    expect(() => approvals.consume(id, binding)).toThrow(ApprovalError);
  });

  it('keeps its own copy of the writes', () => {
    const approvals = new FillApprovals();
    const mine = writes.map((write) => ({ ...write }));
    const id = approvals.approve(binding, mine);
    mine[0] = { fieldId: 'f2', value: 'changed', overwrite: true };

    expect(approvals.consume(id, binding)).toEqual(writes);
  });

  it.each<[string, Partial<FillBinding>]>([
    ['another tab', { tabId: 8 }],
    ['another frame', { frameId: 3 }],
    ['another document', { documentId: 'DOC-2' }],
    ['another origin', { origin: 'https://evil.example' }],
    ['another revision', { revision: '00000000-0000-4000-8000-000000000002' }],
  ])('refuses %s, and the approval is spent', (_name, change) => {
    const approvals = new FillApprovals();
    const id = approvals.approve(binding, writes);

    expect(() => approvals.consume(id, { ...binding, ...change })).toThrow(ApprovalError);
    expect(() => approvals.consume(id, binding)).toThrow(ApprovalError);
  });

  it('refuses an unknown ID and an approval of nothing', () => {
    const approvals = new FillApprovals();

    expect(() => approvals.consume('nope', binding)).toThrow(ApprovalError);
    expect(() => approvals.approve(binding, [])).toThrow(ApprovalError);
  });

  it('keeps one approval at a time: a new one replaces the last', () => {
    const approvals = new FillApprovals();
    const first = approvals.approve(binding, writes);
    const second = approvals.approve(binding, writes);

    expect(second).not.toBe(first);
    expect(() => approvals.consume(first, binding)).toThrow(ApprovalError);
    expect(approvals.consume(second, binding)).toEqual(writes);
  });
});
