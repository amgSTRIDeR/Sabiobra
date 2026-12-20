import { describe, expect, it } from 'vitest';
import { TabResults } from './tab-results';

describe('TabResults', () => {
  it('keeps the last result of each tab', () => {
    const results = new TabResults<string>();

    results.set(1, results.visit(1), 'first');
    results.set(1, results.visit(1), 'second');
    results.set(2, results.visit(2), 'other');

    expect(results.get(1)).toBe('second');
    expect(results.get(2)).toBe('other');
  });

  it('forgets a tab that navigates', () => {
    const results = new TabResults<string>();
    results.set(1, results.visit(1), 'result');

    results.forget(1);

    expect(results.get(1)).toBeUndefined();
  });

  // ADR 0011: results belong to the profile they were made in; a switch forgets them all.
  it('forgets every tab at once', () => {
    const results = new TabResults<string>();
    results.set(1, results.visit(1), 'one');
    results.set(2, results.visit(2), 'two');
    const visit = results.visit(2);

    results.forgetAll();
    results.set(2, visit, 'late');

    expect(results.get(1)).toBeUndefined();
    expect(results.get(2)).toBeUndefined();
  });

  it('drops a result that finishes after its tab navigated', () => {
    const results = new TabResults<string>();
    const visit = results.visit(1);

    results.forget(1);
    results.set(1, visit, 'stale');

    expect(results.get(1)).toBeUndefined();
  });

  it('updates the result a tab keeps, and nothing for a tab without one', () => {
    const results = new TabResults<string>();
    results.set(1, results.visit(1), 'result');

    results.update(1, (value) => `${value}, edited`);
    results.update(2, (value) => `${value}, edited`);

    expect(results.get(1)).toBe('result, edited');
    expect(results.get(2)).toBeUndefined();
  });
});
