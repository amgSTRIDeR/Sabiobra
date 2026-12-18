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
