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

  it('drops a result that finishes after its tab navigated', () => {
    const results = new TabResults<string>();
    const visit = results.visit(1);

    results.forget(1);
    results.set(1, visit, 'stale');

    expect(results.get(1)).toBeUndefined();
  });
});
