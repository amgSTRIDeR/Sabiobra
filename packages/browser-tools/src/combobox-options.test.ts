// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { readComboboxOptions } from './combobox';
import { inspectForm } from './form-inspect';

/**
 * A Material UI style select: opens on mousedown with its options in a list at the end of the body,
 * closes on Escape (or, when `ignoresEscape`, only on a second press).
 */
function customSelect(label: string, options: string[], { ignoresEscape = false } = {}): HTMLElement {
  const host = document.createElement('div');
  host.innerHTML = `<p>${label}</p><div role="combobox" aria-haspopup="listbox" tabindex="0">\u200b</div>`;
  document.body.append(host);
  const select = host.querySelector<HTMLElement>('[role=combobox]') as HTMLElement;
  let list: HTMLElement | null = null;
  const close = () => {
    list?.remove();
    list = null;
  };
  select.addEventListener('mousedown', () => {
    if (list) {
      close();
      return;
    }
    setTimeout(() => {
      list = document.createElement('ul');
      list.setAttribute('role', 'listbox');
      for (const text of options) {
        const option = document.createElement('li');
        option.setAttribute('role', 'option');
        option.textContent = text;
        option.addEventListener('click', () => {
          select.textContent = text;
          close();
        });
        list.append(option);
      }
      document.body.append(list);
    }, 10);
  });
  if (!ignoresEscape) {
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') close();
    });
  }
  return select;
}

/** A Material UI Autocomplete as on the owner's form: an input that opens its whole list on mousedown. */
function autocomplete(label: string, options: string[]): HTMLInputElement {
  const host = document.createElement('div');
  host.innerHTML = `<p>${label}</p><div class="MuiAutocomplete-root"><input role="combobox" aria-autocomplete="list" aria-expanded="false" id="ac${options.length}" placeholder="Search" name="q${options.length}"><button type="button" aria-label="Open" tabindex="-1"></button></div>`;
  document.body.append(host);
  const input = host.querySelector('input') as HTMLInputElement;
  let list: HTMLElement | null = null;
  const close = () => {
    list?.remove();
    list = null;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-controls');
  };
  input.addEventListener('mousedown', () => {
    if (list) return close();
    list = document.createElement('ul');
    list.setAttribute('role', 'listbox');
    list.id = `${input.id}-listbox`;
    for (const text of options) {
      const option = document.createElement('li');
      option.setAttribute('role', 'option');
      option.textContent = text;
      list.append(option);
    }
    document.body.append(list);
    input.setAttribute('aria-expanded', 'true');
    input.setAttribute('aria-controls', list.id);
  });
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close();
  });
  return input;
}

beforeEach(() => {
  document.body.innerHTML = '';
});

describe('readComboboxOptions', () => {
  it('opens each custom select, reads its options and closes it with nothing chosen', async () => {
    const country = customSelect('Country', ['Argentina', 'Uruguay']);
    customSelect('Seniority', ['Junior', 'Senior']);
    const inspected = inspectForm(document);

    await readComboboxOptions(inspected);

    expect(inspected.inspection.fields.map((field) => [field.label, field.options])).toEqual([
      [
        'Country',
        [
          { value: 'Argentina', label: 'Argentina' },
          { value: 'Uruguay', label: 'Uruguay' },
        ],
      ],
      [
        'Seniority',
        [
          { value: 'Junior', label: 'Junior' },
          { value: 'Senior', label: 'Senior' },
        ],
      ],
    ]);
    expect(country.textContent).toBe('\u200b');
    expect(document.querySelector('[role=listbox]')).toBeNull();
  });

  it('closes a list that ignores Escape with a second press', async () => {
    customSelect('Team', ['Platform'], { ignoresEscape: true });
    const inspected = inspectForm(document);

    await readComboboxOptions(inspected);

    expect(inspected.inspection.fields[0]?.options).toEqual([{ value: 'Platform', label: 'Platform' }]);
    expect(document.querySelector('[role=listbox]')).toBeNull();
  });

  it('opens a Material UI Autocomplete without typing and reads its whole list', async () => {
    const input = autocomplete('Are you legally authorized to work in the country where you are applying?*', ['Yes', 'No']);
    let typed = false;
    input.addEventListener('input', () => {
      typed = true;
    });
    const inspected = inspectForm(document);

    await readComboboxOptions(inspected);

    expect(inspected.inspection.fields[0]?.options).toEqual([
      { value: 'Yes', label: 'Yes' },
      { value: 'No', label: 'No' },
    ]);
    expect(typed).toBe(false);
    expect(input.value).toBe('');
    expect(document.querySelector('[role=listbox]')).toBeNull();
  });

  it('leaves an Autocomplete with a list too long to read for typing', async () => {
    autocomplete(
      'Country',
      Array.from({ length: 250 }, (_, index) => `Country ${index}`),
    );
    const inspected = inspectForm(document);

    await readComboboxOptions(inspected);

    expect(inspected.inspection.fields[0]?.options).toEqual([]);
    expect(document.querySelector('[role=listbox]')).toBeNull();
  });

  it('leaves autocompletes and selects that do not open without options', async () => {
    document.body.innerHTML = `
      <label>City <input role="combobox" aria-autocomplete="list" name="city"></label>
      <p>Team</p><div role="combobox" aria-haspopup="listbox" tabindex="0"></div>`;
    let typed = false;
    document.querySelector('input')?.addEventListener('input', () => {
      typed = true;
    });
    const inspected = inspectForm(document);

    await readComboboxOptions(inspected, { waitMs: 100 });

    expect(inspected.inspection.fields.map((field) => field.options)).toEqual([[], []]);
    expect(typed).toBe(false);
  });

  it('skips empty options and keeps at most 200', async () => {
    customSelect('Country', ['', ...Array.from({ length: 250 }, (_, index) => `Country ${index}`)]);
    const inspected = inspectForm(document);

    await readComboboxOptions(inspected);

    const options = inspected.inspection.fields[0]?.options ?? [];
    expect(options).toHaveLength(200);
    expect(options[0]).toEqual({ value: 'Country 0', label: 'Country 0' });
  });
});

describe('readComboboxOptions in a shadow root', () => {
  it('reads the list a select opens inside the same shadow root', async () => {
    document.body.innerHTML = '<div id="root"></div>';
    const shadow = (document.getElementById('root') as HTMLElement).attachShadow({ mode: 'open' });
    shadow.innerHTML = '<label for="c">Currency</label><button type="button" role="combobox" id="c">US Dollar</button>';
    const button = shadow.getElementById('c') as HTMLElement;
    button.addEventListener('mousedown', () => {
      setTimeout(() => {
        const list = document.createElement('div');
        list.setAttribute('role', 'listbox');
        list.innerHTML = '<div role="option">Euro</div><div role="option">US Dollar</div>';
        shadow.append(list);
      }, 10);
    });
    shadow.addEventListener('keydown', (event) => {
      if ((event as KeyboardEvent).key === 'Escape') shadow.querySelector('[role=listbox]')?.remove();
    });
    const inspected = inspectForm(document);

    await readComboboxOptions(inspected);

    expect(inspected.inspection.fields.map((field) => [field.label, field.options.map((option) => option.value)])).toEqual([
      ['Currency', ['Euro', 'US Dollar']],
    ]);
  });
});
