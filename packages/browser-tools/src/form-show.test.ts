// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { registerForm } from './form-fill';
import { inspectForm } from './form-inspect';
import { showField } from './form-show';

const REVISION = '00000000-0000-4000-8000-000000000001';

beforeEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
});

function setForm(html: string) {
  document.body.innerHTML = html;
  const inspected = inspectForm(document);
  return { registry: registerForm(inspected, REVISION), ids: inspected.inspection.fields.map((field) => field.id) };
}

describe('showField', () => {
  it('scrolls the field into view and outlines it for a moment, without focus or events', () => {
    vi.useFakeTimers();
    const { registry, ids } = setForm('<label>Email <input name="email" style="outline: 1px solid red"></label>');
    const input = document.querySelector('input') as HTMLInputElement;
    const scrolled = vi.fn();
    input.scrollIntoView = scrolled;
    const events: string[] = [];
    for (const type of ['focus', 'input', 'change', 'click']) input.addEventListener(type, () => events.push(type));

    expect(showField(registry, { revision: REVISION, fieldId: ids[0] as string })).toBe('shown');

    expect(scrolled).toHaveBeenCalledWith({ block: 'center', behavior: 'smooth' });
    expect(input.style.outline).not.toBe('1px solid red');
    vi.advanceTimersByTime(2_000);
    expect(input.style.outline).toBe('1px solid red');
    expect(events).toEqual([]);
    expect(document.activeElement).not.toBe(input);
  });

  it('shows a field the app does not fill, such as a file upload', () => {
    const { registry, ids } = setForm('<label>Resume <input type="file" name="cv"></label>');
    const input = document.querySelector('input') as HTMLInputElement;
    input.scrollIntoView = vi.fn();

    expect(showField(registry, { revision: REVISION, fieldId: ids[0] as string })).toBe('shown');
    expect(input.scrollIntoView).toHaveBeenCalled();
  });

  it('reports a changed page: another revision, an unknown field, or one that left the page', () => {
    const { registry, ids } = setForm('<label>Email <input name="email"></label>');
    const id = ids[0] as string;

    expect(showField(undefined, { revision: REVISION, fieldId: id })).toBe('page_changed');
    expect(showField(registry, { revision: '00000000-0000-4000-8000-000000000002', fieldId: id })).toBe('page_changed');
    expect(showField(registry, { revision: REVISION, fieldId: 'f99' })).toBe('page_changed');
    document.body.innerHTML = '';
    expect(showField(registry, { revision: REVISION, fieldId: id })).toBe('page_changed');
  });
});
