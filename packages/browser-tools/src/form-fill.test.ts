// @vitest-environment jsdom
import type { FormFillWrite } from '@sabiobra/contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import { fillForm, type FormRegistry, registerForm } from './form-fill';
import { inspectForm } from './form-inspect';

const REVISION = '00000000-0000-4000-8000-000000000001';
let registry: FormRegistry;

function setForm(html: string): void {
  document.body.innerHTML = html;
  registry = registerForm(inspectForm(document), REVISION);
}

const write = (fieldId: string, value: string, overwrite = false): FormFillWrite => ({ fieldId, value, overwrite });
const fill = (...writes: FormFillWrite[]) => fillForm(registry, { revision: REVISION, writes });
const $ = <T extends Element>(selector: string) => document.querySelector(selector) as T;

/** Events the page would see, in order, as `type:name`. */
function recordEvents(): string[] {
  const seen: string[] = [];
  for (const type of ['input', 'change', 'click']) {
    document.body.addEventListener(type, (event) => {
      seen.push(`${type}:${(event.target as HTMLInputElement).name}`);
    });
  }
  return seen;
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('fillForm', () => {
  it('fills text, textarea, select, radio and checkbox fields, firing the events the page listens to', () => {
    setForm(`
      <input name="email">
      <textarea name="about"></textarea>
      <select name="country"><option value="">—</option><option value="UY">Uruguay</option></select>
      <fieldset><legend>Sponsorship</legend>
        <label><input type="radio" name="sponsor" value="Y"> Yes</label>
        <label><input type="radio" name="sponsor" value="N"> No</label>
      </fieldset>
      <label><input type="checkbox" name="relocate"> Willing to relocate</label>`);
    const events = recordEvents();

    const result = fill(
      write('f1', 'jordan@example.com'),
      write('f2', 'Hello'),
      write('f3', 'UY'),
      write('f4', 'N'),
      write('f5', 'checked'),
    );

    expect(result).toEqual({
      status: 'done',
      outcomes: ['f1', 'f2', 'f3', 'f4', 'f5'].map((fieldId) => ({ fieldId, outcome: 'filled' })),
    });
    expect($<HTMLInputElement>('[name=email]').value).toBe('jordan@example.com');
    expect($<HTMLTextAreaElement>('[name=about]').value).toBe('Hello');
    expect($<HTMLSelectElement>('[name=country]').value).toBe('UY');
    expect($<HTMLInputElement>('[name=sponsor][value=N]').checked).toBe(true);
    expect($<HTMLInputElement>('[name=relocate]').checked).toBe(true);
    expect(events).toEqual([
      'input:email',
      'change:email',
      'input:about',
      'change:about',
      'input:country',
      'change:country',
      'click:sponsor',
      'input:sponsor',
      'change:sponsor',
      'click:relocate',
      'input:relocate',
      'change:relocate',
    ]);
  });

  it('sets a controlled input through the native setter, past a value property of its own', () => {
    setForm('<input name="city">');
    const input = $<HTMLInputElement>('[name=city]');
    // Like React's value tracker: a setter on the element itself that swallows the change.
    const swallowed: string[] = [];
    Object.defineProperty(input, 'value', {
      configurable: true,
      get: () => Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.get?.call(input),
      set: (value: string) => swallowed.push(value),
    });

    expect(fill(write('f1', 'Montevideo'))).toMatchObject({ status: 'done' });
    expect(input.value).toBe('Montevideo');
    expect(swallowed).toEqual([]);
  });

  it('leaves a checkbox that is already checked alone', () => {
    setForm('<label><input type="checkbox" name="remote" checked> Remote</label>');
    registry = registerForm(inspectForm(document), REVISION);
    const events = recordEvents();

    expect(fill(write('f1', 'checked', true))).toMatchObject({ status: 'done' });
    expect($<HTMLInputElement>('[name=remote]').checked).toBe(true);
    expect(events).toEqual([]);
  });

  it('reports a value the page changed back as not verified', () => {
    setForm('<input name="phone">');
    const input = $<HTMLInputElement>('[name=phone]');
    input.addEventListener('input', () => {
      input.value = input.value.replace(/\D/g, '');
    });

    expect(fill(write('f1', '+598 99'))).toEqual({ status: 'done', outcomes: [{ fieldId: 'f1', outcome: 'not_verified' }] });
  });

  describe('writes nothing when the page is not as inspected', () => {
    const cases: Array<[string, () => void]> = [
      ['a field was removed', () => $('[name=b]').remove()],
      ['a field was hidden', () => $<HTMLElement>('[name=b]').style.setProperty('display', 'none')],
      ['a field was disabled', () => $<HTMLInputElement>('[name=b]').setAttribute('disabled', '')],
      ['a field was filled since', () => ($<HTMLInputElement>('[name=b]').value = 'typed by the user')],
      ['a field changed its type', () => $<HTMLInputElement>('[name=b]').setAttribute('type', 'password')],
    ];

    it.each(cases)('%s', (_name, change) => {
      setForm('<input name="a"><input name="b">');
      change();

      expect(fill(write('f1', 'one'), write('f2', 'two'))).toEqual({ status: 'page_changed' });
      expect($<HTMLInputElement>('[name=a]').value).toBe('');
    });

    it('another revision', () => {
      setForm('<input name="a">');

      expect(fillForm(registry, { revision: '00000000-0000-4000-8000-000000000002', writes: [write('f1', 'x')] })).toEqual({
        status: 'page_changed',
      });
      expect($<HTMLInputElement>('[name=a]').value).toBe('');
    });

    it('no inspection in this document', () => {
      expect(fillForm(undefined, { revision: REVISION, writes: [write('f1', 'x')] })).toEqual({ status: 'page_changed' });
    });
  });

  it('replaces a value that was there at inspection only when the user chose to', () => {
    setForm('<input name="city" value="Buenos Aires">');

    expect(fill(write('f1', 'Montevideo'))).toEqual({ status: 'invalid' });
    expect($<HTMLInputElement>('[name=city]').value).toBe('Buenos Aires');
    expect(fill(write('f1', 'Montevideo', true))).toMatchObject({ status: 'done' });
    expect($<HTMLInputElement>('[name=city]').value).toBe('Montevideo');
  });

  it.each([
    ['an unknown field', '<input name="a">', write('f9', 'x')],
    ['an unsupported field', '<input type="password" name="pw">', write('f1', 'secret')],
    ['an option the select does not have', '<select name="s"><option value="a">A</option></select>', write('f1', 'b')],
    ['a value no radio has', '<label><input type="radio" name="r" value="a"> A</label>', write('f1', 'b')],
    ['a checkbox value other than checked', '<label><input type="checkbox" name="c"> C</label>', write('f1', 'yes')],
    [
      'a checkbox group',
      '<input type="checkbox" name="g" value="1"><input type="checkbox" name="g" value="2">',
      write('f1', '1'),
    ],
  ])('rejects %s and writes nothing', (_name, html, bad) => {
    setForm(`<input name="ok">${html}`);
    const ok = write('f1', 'fine');
    const writes = bad.fieldId === 'f1' ? [{ ...bad, fieldId: 'f2' }, { ...ok }] : [ok, bad];

    expect(fill(...writes)).toEqual({ status: 'invalid' });
    expect($<HTMLInputElement>('[name=ok]').value).toBe('');
  });
});
