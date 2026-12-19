// @vitest-environment jsdom
import type { FormFillWrite } from '@sabiobra/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fillForm, type FormRegistry, registerForm } from './form-fill';
import { inspectForm } from './form-inspect';

const REVISION = '00000000-0000-4000-8000-000000000001';
let registry: FormRegistry;

function setForm(html: string): void {
  document.body.innerHTML = html;
  registry = registerForm(inspectForm(document), REVISION);
}

const CHECKBOX_GROUP =
  '<label><input type="checkbox" name="g" value="1"> One</label><label><input type="checkbox" name="g" value="2"> Two</label>';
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
  it('fills text, textarea, select, radio and checkbox fields, firing the events the page listens to', async () => {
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

    const result = await fill(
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

  it('sets a controlled input through the native setter, past a value property of its own', async () => {
    setForm('<input name="city">');
    const input = $<HTMLInputElement>('[name=city]');
    // Like React's value tracker: a setter on the element itself that swallows the change.
    const swallowed: string[] = [];
    Object.defineProperty(input, 'value', {
      configurable: true,
      get: () => Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.get?.call(input),
      set: (value: string) => swallowed.push(value),
    });

    expect(await fill(write('f1', 'Montevideo'))).toMatchObject({ status: 'done' });
    expect(input.value).toBe('Montevideo');
    expect(swallowed).toEqual([]);
  });

  it('leaves a checkbox that is already checked alone', async () => {
    setForm('<label><input type="checkbox" name="remote" checked> Remote</label>');
    registry = registerForm(inspectForm(document), REVISION);
    const events = recordEvents();

    expect(await fill(write('f1', 'checked', true))).toMatchObject({ status: 'done' });
    expect($<HTMLInputElement>('[name=remote]').checked).toBe(true);
    expect(events).toEqual([]);
  });

  it('reports a value the page changed back as not verified', async () => {
    setForm('<input name="phone">');
    const input = $<HTMLInputElement>('[name=phone]');
    input.addEventListener('input', () => {
      input.value = input.value.replace(/\D/g, '');
    });

    expect(await fill(write('f1', '+598 99'))).toEqual({
      status: 'done',
      outcomes: [{ fieldId: 'f1', outcome: 'not_verified' }],
    });
  });

  describe('writes nothing when the page is not as inspected', () => {
    const cases: Array<[string, () => void]> = [
      ['a field was removed', () => $('[name=b]').remove()],
      ['a field was hidden', () => $<HTMLElement>('[name=b]').style.setProperty('display', 'none')],
      ['a field was disabled', () => $<HTMLInputElement>('[name=b]').setAttribute('disabled', '')],
      ['a field was filled since', () => ($<HTMLInputElement>('[name=b]').value = 'typed by the user')],
      ['a field changed its type', () => $<HTMLInputElement>('[name=b]').setAttribute('type', 'password')],
    ];

    it.each(cases)('%s', async (_name, change) => {
      setForm('<input name="a"><input name="b">');
      change();

      expect(await fill(write('f1', 'one'), write('f2', 'two'))).toEqual({ status: 'page_changed' });
      expect($<HTMLInputElement>('[name=a]').value).toBe('');
    });

    it('another revision', async () => {
      setForm('<input name="a">');

      expect(await fillForm(registry, { revision: '00000000-0000-4000-8000-000000000002', writes: [write('f1', 'x')] })).toEqual({
        status: 'page_changed',
      });
      expect($<HTMLInputElement>('[name=a]').value).toBe('');
    });

    it('no inspection in this document', async () => {
      expect(await fillForm(undefined, { revision: REVISION, writes: [write('f1', 'x')] })).toEqual({ status: 'page_changed' });
    });
  });

  it('ticks the chosen options of a checkbox group by position, even when their values repeat, and unticks none', async () => {
    setForm(`<p>Which stacks have you used? (Select all that apply)</p>
      <label><input type="checkbox" name="stack"> Node.js</label>
      <label><input type="checkbox" name="stack"> Python</label>
      <label><input type="checkbox" name="stack"> Java</label>`);
    const boxes = [...document.querySelectorAll<HTMLInputElement>('input')];
    const seen = recordEvents();

    expect(await fill(write('f1', '[0,2]'))).toEqual({ status: 'done', outcomes: [{ fieldId: 'f1', outcome: 'filled' }] });
    expect(boxes.map((box) => box.checked)).toEqual([true, false, true]);
    expect(seen.filter((event) => event.startsWith('click'))).toEqual(['click:stack', 'click:stack']);
  });

  it('adds to a checkbox group that had a tick only when the user chose to replace', async () => {
    setForm(`<label><input type="checkbox" name="stack" value="a" checked> Node.js</label>
      <label><input type="checkbox" name="stack" value="b"> Python</label>`);
    const boxes = [...document.querySelectorAll<HTMLInputElement>('input')];

    expect(await fill(write('f1', '[1]'))).toEqual({ status: 'invalid' });
    expect(await fill(write('f1', '[1]', true))).toMatchObject({ status: 'done' });
    expect(boxes.map((box) => box.checked)).toEqual([true, true]);
  });

  describe('attaching a file', () => {
    const PDF = { name: 'Jordan Rivera CV.pdf', data: btoa('%PDF-1.7 test') };
    const attach = (fieldId: string, file = PDF): FormFillWrite => ({ fieldId, value: file.name, overwrite: false, file });

    /** jsdom has no DataTransfer and takes only its own FileList, so the page's input keeps what it is given. */
    function stubFiles(input: HTMLInputElement): { events: string[] } {
      const events: string[] = [];
      let files: File[] = [];
      Object.defineProperty(input, 'files', { get: () => files, set: (list: File[]) => (files = [...list]), configurable: true });
      for (const type of ['input', 'change']) input.addEventListener(type, () => events.push(type));
      return { events };
    }

    beforeEach(() => {
      vi.stubGlobal(
        'DataTransfer',
        class {
          readonly files: File[] = [];
          readonly items = { add: (file: File) => this.files.push(file) };
        },
      );
    });

    it('puts the approved PDF in the file input and fires input and change', async () => {
      setForm('<label>Resume/CV <input type="file" name="cv" accept=".pdf,.doc"></label>');
      const input = $<HTMLInputElement>('[name=cv]');
      const { events } = stubFiles(input);

      expect(await fill(attach('f1'))).toEqual({ status: 'done', outcomes: [{ fieldId: 'f1', outcome: 'filled' }] });
      const [file] = input.files as unknown as File[];
      expect(file?.name).toBe('Jordan Rivera CV.pdf');
      expect(file?.type).toBe('application/pdf');
      expect(await file?.text()).toBe('%PDF-1.7 test');
      expect(events).toEqual(['input', 'change']);
    });

    it('leaves a field that takes no PDF alone and says so', async () => {
      setForm('<label>Photo <input type="file" name="photo" accept="image/*"></label>');
      const input = $<HTMLInputElement>('[name=photo]');
      stubFiles(input);

      expect(await fill(attach('f1'))).toEqual({ status: 'done', outcomes: [{ fieldId: 'f1', outcome: 'not_verified' }] });
      expect(input.files).toHaveLength(0);
    });

    it.each([
      ['a file for a field that is not a file input', '<input name="city">', attach('f1')],
      ['a file input without a file', '<input type="file" name="cv">', write('f1', 'cv.pdf')],
      ['a name the file does not have', '<input type="file" name="cv">', { ...attach('f1'), value: 'other.pdf' }],
      ['a file that is not a PDF', '<input type="file" name="cv">', attach('f1', { name: 'cv.exe', data: PDF.data })],
    ])('rejects %s and writes nothing', async (_name, html, bad) => {
      setForm(`<input name="ok">${html}`);

      expect(await fill(write('f1', 'fine'), { ...bad, fieldId: 'f2' })).toEqual({ status: 'invalid' });
      expect($<HTMLInputElement>('[name=ok]').value).toBe('');
    });
  });

  it('replaces a value that was there at inspection only when the user chose to', async () => {
    setForm('<input name="city" value="Buenos Aires">');

    expect(await fill(write('f1', 'Montevideo'))).toEqual({ status: 'invalid' });
    expect($<HTMLInputElement>('[name=city]').value).toBe('Buenos Aires');
    expect(await fill(write('f1', 'Montevideo', true))).toMatchObject({ status: 'done' });
    expect($<HTMLInputElement>('[name=city]').value).toBe('Montevideo');
  });

  it.each([
    ['an unknown field', '<input name="a">', write('f9', 'x')],
    ['an unsupported field', '<input type="password" name="pw">', write('f1', 'secret')],
    ['an option the select does not have', '<select name="s"><option value="a">A</option></select>', write('f1', 'b')],
    ['a value no radio has', '<label><input type="radio" name="r" value="a"> A</label>', write('f1', 'b')],
    ['a checkbox value other than checked', '<label><input type="checkbox" name="c"> C</label>', write('f1', 'yes')],
    ['a checkbox group value that is not a list of options', CHECKBOX_GROUP, write('f1', '1')],
    ['a checkbox group option it does not have', CHECKBOX_GROUP, write('f1', '[0,3]')],
    ['a checkbox group option twice', CHECKBOX_GROUP, write('f1', '[1,1]')],
    ['no checkbox group option', CHECKBOX_GROUP, write('f1', '[]')],
  ])('rejects %s and writes nothing', async (_name, html, bad) => {
    setForm(`<input name="ok">${html}`);
    const ok = write('f1', 'fine');
    const writes = bad.fieldId === 'f1' ? [{ ...bad, fieldId: 'f2' }, { ...ok }] : [ok, bad];

    expect(await fill(...writes)).toEqual({ status: 'invalid' });
    expect($<HTMLInputElement>('[name=ok]').value).toBe('');
  });
});

/**
 * A Material UI style select: a div that opens on mousedown, its options in a list added to the end
 * of the body; a click on an option shows it in the div and closes the list.
 */
function customSelect(label: string, options: string[]): HTMLElement {
  const host = document.createElement('div');
  host.innerHTML = `<p>${label}</p><div><div role="combobox" aria-haspopup="listbox" tabindex="0"><span>\u200b</span></div><input aria-hidden="true" tabindex="-1" value=""></div>`;
  document.body.append(host);
  const select = host.querySelector<HTMLElement>('[role=combobox]') as HTMLElement;
  const stored = host.querySelector<HTMLInputElement>('input') as HTMLInputElement;
  select.addEventListener('mousedown', () => {
    // Opens a moment later, as a framework would after a render.
    setTimeout(() => {
      const list = document.createElement('ul');
      list.setAttribute('role', 'listbox');
      for (const text of options) {
        const option = document.createElement('li');
        option.setAttribute('role', 'option');
        option.textContent = text;
        option.addEventListener('click', () => {
          select.textContent = text;
          stored.value = text.toLowerCase();
          list.remove();
        });
        list.append(option);
      }
      document.body.append(list);
    }, 20);
  });
  return select;
}

/** An autocomplete: typing shows the options that contain the text; a click puts the option in the input. */
function autocomplete(label: string, options: string[]): HTMLInputElement {
  const host = document.createElement('div');
  host.innerHTML = `<label>${label} <input role="combobox" aria-autocomplete="list" aria-controls="ac-list" name="ac"></label>`;
  document.body.append(host);
  const input = host.querySelector('input') as HTMLInputElement;
  input.addEventListener('input', () => {
    document.getElementById('ac-list')?.remove();
    const list = document.createElement('ul');
    list.id = 'ac-list';
    list.setAttribute('role', 'listbox');
    for (const text of options.filter((each) => each.toLowerCase().includes(input.value.toLowerCase()))) {
      const option = document.createElement('li');
      option.setAttribute('role', 'option');
      option.textContent = text;
      option.addEventListener('click', () => {
        input.value = text;
        // What the site keeps: only a chosen option counts, not typed text.
        input.dataset.chosen = text;
        list.remove();
      });
      list.append(option);
    }
    document.body.append(list);
  });
  return input;
}

describe('fillForm with custom selects', () => {
  const register = () => {
    registry = registerForm(inspectForm(document), REVISION);
  };

  it('opens a custom select and picks the option with the text, ignoring case', async () => {
    const select = customSelect('Country', ['Argentina', 'Uruguay', 'Uruguay (other)']);
    register();

    expect(await fill(write('f1', 'uruguay'))).toEqual({ status: 'done', outcomes: [{ fieldId: 'f1', outcome: 'filled' }] });
    expect(select.textContent).toBe('Uruguay');
    expect(document.querySelector('[role=listbox]')).toBeNull();
  });

  it('picks the one option that starts with the text when none matches it whole', async () => {
    const select = customSelect('Visa sponsorship', ['Yes, I will need it', 'No, I will not']);
    register();

    expect(await fill(write('f1', 'No'))).toMatchObject({ status: 'done', outcomes: [{ outcome: 'filled' }] });
    expect(select.textContent).toBe('No, I will not');
  });

  it('types into an autocomplete and picks the matching option', async () => {
    const input = autocomplete('City', ['Montevideo', 'Monterrey', 'Madrid']);
    register();

    expect(await fill(write('f1', 'Montevideo'))).toMatchObject({ status: 'done', outcomes: [{ outcome: 'filled' }] });
    expect(input.value).toBe('Montevideo');
    expect(input.dataset.chosen).toBe('Montevideo');
  });

  it('leaves the field as it was when no option fits, and closes the list', async () => {
    const select = customSelect('Country', ['Argentina', 'Brazil']);
    const input = autocomplete('City', ['Madrid', 'Monterrey', 'Montevideo']);
    register();
    const closed: string[] = [];
    document.addEventListener('keydown', (event) => closed.push(event.key));

    expect(await fill(write('f1', 'Uruguay'), write('f2', 'Mont'))).toEqual({
      status: 'done',
      outcomes: [
        { fieldId: 'f1', outcome: 'not_verified' },
        { fieldId: 'f2', outcome: 'not_verified' },
      ],
    });
    expect(select.textContent).toBe('\u200b');
    expect(input.value).toBe('');
    expect(closed).toContain('Escape');
  });

  it('gives up on a select that never opens', async () => {
    const host = document.createElement('div');
    host.innerHTML = '<p>Team</p><div role="combobox" aria-haspopup="listbox" tabindex="0"></div>';
    document.body.append(host);
    register();

    expect(await fill(write('f1', 'Platform'))).toEqual({
      status: 'done',
      outcomes: [{ fieldId: 'f1', outcome: 'not_verified' }],
    });
  });

  it('does not click an option of a list that was open before', async () => {
    const other = document.createElement('ul');
    other.setAttribute('role', 'listbox');
    other.innerHTML = '<li role="option">Uruguay</li>';
    let clicked = false;
    other.querySelector('li')?.addEventListener('click', () => {
      clicked = true;
    });
    document.body.append(other);
    const host = document.createElement('div');
    host.innerHTML = '<p>Country</p><div role="combobox" aria-haspopup="listbox" tabindex="0"></div>';
    document.body.append(host);
    register();

    expect(await fill(write('f1', 'Uruguay'))).toMatchObject({ outcomes: [{ outcome: 'not_verified' }] });
    expect(clicked).toBe(false);
  });
});
