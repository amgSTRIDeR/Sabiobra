// @vitest-environment jsdom
import type { FormFillWrite } from '@sabiobra/contracts';
import { beforeEach, describe, expect, it } from 'vitest';
import { readComboboxOptions } from './combobox';
import { fillForm, type FormRegistry, registerForm } from './form-fill';
import { inspectForm } from './form-inspect';

// Choices drawn without inputs, as Google Forms draws them: role="radio" and role="checkbox" elements
// with aria-checked, which the page toggles on a click.

const REVISION = '00000000-0000-4000-8000-000000000002';

/** An option the page itself toggles on a click; a radio unchecks the others of its group. */
function option(role: 'radio' | 'checkbox', label: string, checked = false): string {
  return `<label><div role="${role}" aria-label="${label}" data-value="${label}" aria-checked="${checked}" tabindex="0"></div><span>${label}</span></label>`;
}

const SALARY = `
  <div role="listitem">
    <div id="q1" role="heading"><span>What is your current in-hand salary? (INR)<br></span><span aria-label="Required question"> *</span></div>
    <div role="radiogroup" aria-labelledby="q1 q1-missing" aria-required="true">
      ${option('radio', 'None')}${option('radio', '5k to 10k')}${option('radio', '50k+')}
    </div>
  </div>`;

const TOOLS = `
  <div id="q2" role="heading">Which tools do you use?</div>
  <div role="list" aria-labelledby="q2">
    <div role="listitem">${option('checkbox', 'React')}</div>
    <div role="listitem">${option('checkbox', 'Angular')}</div>
    <div role="listitem">${option('checkbox', 'Vue')}</div>
  </div>`;

/** Clicks toggle aria-checked, as the page's own script does. */
function wireToggles(): void {
  document.body.addEventListener('click', (event) => {
    const target = (event.target as Element).closest('[role="radio"], [role="checkbox"]');
    if (!target) return;
    if (target.getAttribute('role') === 'radio') {
      for (const other of target.closest('[role="radiogroup"]')?.querySelectorAll('[role="radio"]') ?? []) {
        other.setAttribute('aria-checked', 'false');
      }
      target.setAttribute('aria-checked', 'true');
    } else {
      target.setAttribute('aria-checked', String(target.getAttribute('aria-checked') !== 'true'));
    }
  });
}

let registry: FormRegistry;
function setForm(html: string): FormRegistry {
  document.body.innerHTML = html;
  registry = registerForm(inspectForm(document), REVISION);
  return registry;
}
const write = (fieldId: string, value: string, overwrite = false): FormFillWrite => ({ fieldId, value, overwrite });
const fill = (...writes: FormFillWrite[]) => fillForm(registry, { revision: REVISION, writes });
const checked = () =>
  [...document.querySelectorAll('[aria-checked="true"]')].map((element) => element.getAttribute('aria-label'));

beforeEach(() => {
  document.body.innerHTML = '';
  wireToggles();
});

describe('inspectForm with ARIA choices', () => {
  it('describes a radiogroup of role="radio" elements as a radio group named by its heading', () => {
    document.body.innerHTML = SALARY;
    expect(inspectForm(document).inspection.fields).toEqual([
      {
        id: 'f1',
        kind: 'radio-group',
        label: 'What is your current in-hand salary? (INR)',
        name: '',
        autocomplete: '',
        placeholder: '',
        required: true,
        maxLength: null,
        options: [
          { value: 'None', label: 'None' },
          { value: '5k to 10k', label: '5k to 10k' },
          { value: '50k+', label: '50k+' },
        ],
        filled: false,
        unsupported: null,
      },
    ]);
  });

  it('describes role="checkbox" elements of one list as a checkbox group, and a lone one as a checkbox', () => {
    document.body.innerHTML = `${TOOLS}
      <div role="checkbox" aria-checked="true" aria-label="Open to remote work"></div>`;
    const [tools, remote] = inspectForm(document).inspection.fields;
    expect(tools).toMatchObject({
      kind: 'checkbox-group',
      label: 'Which tools do you use?',
      options: [{ label: 'React' }, { label: 'Angular' }, { label: 'Vue' }],
      filled: false,
    });
    expect(remote).toMatchObject({ kind: 'checkbox', label: 'Open to remote work', filled: true });
  });

  it('marks a group with a choice as filled, and a consent group as consent', () => {
    document.body.innerHTML = `
      <div role="radiogroup" aria-label="Notice period">${option('radio', '2 weeks', true)}${option('radio', '1 month')}</div>
      <div role="group" aria-label="Terms">${option('checkbox', 'I agree to the privacy policy')}${option('checkbox', 'Send me news')}</div>`;
    const [notice, terms] = inspectForm(document).inspection.fields;
    expect(notice).toMatchObject({ kind: 'radio-group', filled: true });
    expect(terms).toMatchObject({ kind: 'checkbox-group', unsupported: 'consent' });
  });

  it('leaves out a disabled ARIA choice', () => {
    document.body.innerHTML = `<div role="radiogroup" aria-label="Shift" aria-disabled="true">${option('radio', 'Day')}</div>`;
    expect(inspectForm(document).inspection.fields).toEqual([]);
  });
});

describe('fillForm with ARIA choices', () => {
  it('clicks the chosen radio and reads the choice back', async () => {
    setForm(SALARY);
    await expect(fill(write('f1', '5k to 10k'))).resolves.toEqual({
      status: 'done',
      outcomes: [{ fieldId: 'f1', outcome: 'filled' }],
    });
    expect(checked()).toEqual(['5k to 10k']);
  });

  it('refuses a value that is not one of the options', async () => {
    setForm(SALARY);
    await expect(fill(write('f1', '1 crore'))).resolves.toEqual({ status: 'invalid' });
    expect(checked()).toEqual([]);
  });

  it('ticks the chosen boxes by position and unticks none', async () => {
    setForm(
      TOOLS.replace(
        'aria-label="Vue" data-value="Vue" aria-checked="false"',
        'aria-label="Vue" data-value="Vue" aria-checked="true"',
      ),
    );
    await expect(fill(write('f1', '[0,2]', true))).resolves.toMatchObject({ outcomes: [{ outcome: 'filled' }] });
    expect(checked()).toEqual(['React', 'Vue']);
  });

  it('reports a radio the page does not toggle as not verified', async () => {
    setForm(SALARY);
    document.body.replaceWith(document.body.cloneNode(true));
    registry = registerForm(inspectForm(document), REVISION);
    await expect(fill(write('f1', 'None'))).resolves.toMatchObject({ outcomes: [{ outcome: 'not_verified' }] });
  });

  it('sees a choice made after inspection as a changed page', async () => {
    setForm(SALARY);
    document.querySelector<HTMLElement>('[aria-label="None"]')?.setAttribute('aria-checked', 'true');
    await expect(fill(write('f1', '50k+'))).resolves.toEqual({ status: 'page_changed' });
  });
});

// A dropdown drawn as Google Forms draws it: a listbox with aria-expanded that holds its options; a
// press opens a popup with copies of them, and a click on a copy chooses it.
const COUNTRY = `
  <div id="q3" role="heading">Country of residence</div>
  <div role="listbox" aria-expanded="false" aria-labelledby="q3" aria-required="true" tabindex="0">
    <div role="presentation">
      <div role="option" data-value="" aria-selected="true"><span>Choose</span></div>
      <div role="option" data-value="India" aria-selected="false"><span>India</span></div>
      <div role="option" data-value="Uruguay" aria-selected="false"><span>Uruguay</span></div>
    </div>
    <div class="popup" role="presentation" style="display:none"></div>
  </div>`;

function wireDropdown(): void {
  const listbox = document.querySelector<HTMLElement>('[role="listbox"]') as HTMLElement;
  const popup = listbox.querySelector<HTMLElement>('.popup') as HTMLElement;
  const main = [...listbox.querySelectorAll<HTMLElement>(':scope > div:first-child > [role="option"]')];
  listbox.addEventListener('mousedown', (event) => {
    const copy = (event.target as Element).closest('.popup [role="option"]');
    if (copy) {
      for (const option of main)
        option.setAttribute('aria-selected', String(option.dataset.value === copy.getAttribute('data-value')));
      popup.style.display = 'none';
      listbox.setAttribute('aria-expanded', 'false');
      return;
    }
    popup.innerHTML = main.map((option) => option.outerHTML).join('');
    popup.style.display = '';
    listbox.setAttribute('aria-expanded', 'true');
  });
}

describe('dropdowns drawn as a listbox', () => {
  it('describes the listbox with its options read without opening it', () => {
    document.body.innerHTML = COUNTRY;
    expect(inspectForm(document).inspection.fields).toEqual([
      {
        id: 'f1',
        kind: 'combobox',
        label: 'Country of residence',
        name: '',
        autocomplete: '',
        placeholder: '',
        required: true,
        maxLength: null,
        options: [
          { value: 'India', label: 'India' },
          { value: 'Uruguay', label: 'Uruguay' },
        ],
        filled: false,
        unsupported: null,
      },
    ]);
  });

  it('sees a chosen option as filled', () => {
    document.body.innerHTML = COUNTRY.replace(
      'data-value="India" aria-selected="false"',
      'data-value="India" aria-selected="true"',
    ).replace('data-value="" aria-selected="true"', 'data-value="" aria-selected="false"');
    expect(inspectForm(document).inspection.fields[0]).toMatchObject({ filled: true });
  });

  it('opens the dropdown, chooses the option in its popup and reads the choice back', async () => {
    setForm(COUNTRY);
    wireDropdown();
    await expect(fill(write('f1', 'Uruguay'))).resolves.toEqual({
      status: 'done',
      outcomes: [{ fieldId: 'f1', outcome: 'filled' }],
    });
    expect(document.querySelector('[data-value="Uruguay"]')?.getAttribute('aria-selected')).toBe('true');
    expect(document.querySelector('[role="listbox"]')?.getAttribute('aria-expanded')).toBe('false');
  });

  it('refuses a value that is not one of its options', async () => {
    setForm(COUNTRY);
    await expect(fill(write('f1', 'Atlantis'))).resolves.toEqual({ status: 'invalid' });
  });
});

describe('readComboboxOptions on a dropdown', () => {
  it('leaves a dropdown that holds its options closed', async () => {
    document.body.innerHTML = COUNTRY;
    wireDropdown();
    const inspected = inspectForm(document);
    await readComboboxOptions(inspected, { waitMs: 50 });
    expect(document.querySelector('[role="listbox"]')?.getAttribute('aria-expanded')).toBe('false');
    expect(inspected.inspection.fields[0]?.options).toHaveLength(2);
  });
});

// Chips drawn as buttons with role="checkbox", side by side in a label with the question and a hint,
// with no group around them; the page re-renders aria-checked a moment after the click.
const CHIPS = `
  <label class="block">
    <div><span>Which AI tools are in your daily workflow?</span></div>
    <p>Pick all you actively use, not just tried.</p>
    <div><div><div class="chips">
      <button type="button" role="checkbox" aria-checked="true">Claude Code</button>
      <button type="button" role="checkbox" aria-checked="false">Cursor</button>
      <button type="button" role="checkbox" aria-checked="false">Codex CLI</button>
      <button type="button" role="checkbox" aria-checked="false">Other</button>
    </div></div></div>
  </label>`;

describe('chips drawn as buttons', () => {
  it('groups the role="checkbox" buttons of one parent, named by the label around them', () => {
    document.body.innerHTML = CHIPS;
    const [tools, ...rest] = inspectForm(document).inspection.fields;
    expect(rest).toEqual([]);
    expect(tools).toMatchObject({
      kind: 'checkbox-group',
      label: 'Which AI tools are in your daily workflow? Pick all you actively use, not just tried.',
      options: [
        { value: 'Claude Code', label: 'Claude Code' },
        { value: 'Cursor', label: 'Cursor' },
        { value: 'Codex CLI', label: 'Codex CLI' },
        { value: 'Other', label: 'Other' },
      ],
      filled: true,
    });
  });

  it('ticks a chip the page marks a moment after the click, and never the first one through the label', async () => {
    document.body.innerHTML = CHIPS;
    document.body.addEventListener(
      'click',
      (event) => {
        // The page's own handler runs after a render; the shared toggle above must not run too.
        event.stopImmediatePropagation();
        const chip = (event.target as Element).closest('[role="checkbox"]');
        if (chip) setTimeout(() => chip.setAttribute('aria-checked', String(chip.getAttribute('aria-checked') !== 'true')), 20);
      },
      { capture: true },
    );
    registry = registerForm(inspectForm(document), REVISION);
    await expect(fill(write('f1', '[1,2]', true))).resolves.toMatchObject({ outcomes: [{ outcome: 'filled' }] });
    expect([...document.querySelectorAll('[aria-checked="true"]')].map((chip) => chip.textContent)).toEqual([
      'Claude Code',
      'Cursor',
      'Codex CLI',
    ]);
  });
});
