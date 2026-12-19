// @vitest-environment jsdom
import { formInspectionSchema } from '@sabiobra/contracts';
import { describe, expect, it } from 'vitest';
import { inspectForm } from './form-inspect';

function inspect(html: string) {
  document.body.innerHTML = html;
  return inspectForm(document);
}

const fields = (html: string) => inspect(html).inspection.fields;

describe('inspectForm', () => {
  it('describes text fields with their label, attributes and constraints, valid by the schema', () => {
    const { inspection } = inspect(`
      <form>
        <label for="name">Full name *</label>
        <input id="name" name="full_name" autocomplete="name" required maxlength="80">
        <label>Email <input type="email" name="email" placeholder="you@example.com"></label>
        <input type="tel" aria-label="Phone">
        <textarea name="cover" aria-labelledby="cover-q"></textarea>
        <p id="cover-q">Why <b>us</b>?</p>
      </form>`);

    expect(formInspectionSchema.parse(inspection)).toEqual(inspection);
    expect(inspection.origin).toBe(document.location.origin);
    expect(inspection.truncated).toBe(false);
    expect(inspection.fields).toEqual([
      {
        id: 'f1',
        kind: 'text',
        label: 'Full name',
        name: 'full_name',
        autocomplete: 'name',
        placeholder: '',
        required: true,
        maxLength: 80,
        options: [],
        filled: false,
        unsupported: null,
      },
      expect.objectContaining({ id: 'f2', kind: 'email', label: 'Email', placeholder: 'you@example.com' }),
      expect.objectContaining({ id: 'f3', kind: 'tel', label: 'Phone', name: '' }),
      expect.objectContaining({ id: 'f4', kind: 'textarea', label: 'Why us?', name: 'cover' }),
    ]);
  });

  it('takes the text shown before a field when its label is empty, as in Material UI', () => {
    const [phone, salary] = fields(`
      <div class="MuiGrid-root"><p class="MuiTypography-root">Phone*</p><div class="MuiFormControl-root"><label class="MuiFormLabel-root" data-shrink="true"></label><div class="MuiInputBase-root"><input aria-invalid="false" autocomplete="off" placeholder="Enter" type="text" value="" name="72eb7fb0"><fieldset aria-hidden="true"><legend><span aria-hidden="true"></span></legend></fieldset></div></div></div>
      <div><p>In your LOCAL CURRENCY, what is your desired gross salary?*</p><div><input type="number" placeholder="Enter" name="9a1c"></div></div>`);

    expect(phone).toMatchObject({ label: 'Phone', placeholder: 'Enter' });
    expect(salary).toMatchObject({ kind: 'number', label: 'In your LOCAL CURRENCY, what is your desired gross salary?' });
  });

  it('names a radio group without a legend by the text before it', () => {
    const [group] = fields(`
      <p>Are you willing to relocate?*</p>
      <div role="radiogroup"><label><input type="radio" name="r" value="y"><span>Yes</span></label><label><input type="radio" name="r" value="n"><span>No</span></label></div>`);

    expect(group).toMatchObject({ kind: 'radio-group', label: 'Are you willing to relocate?' });
  });

  it('does not take the text before another field for a field without one', () => {
    const [, second] = fields(`
      <div><p>City</p><input name="city"></div>
      <div><input name="unnamed"></div>`);

    expect(second).toMatchObject({ label: '' });
  });

  it('reports whether a field is filled, never its value', () => {
    const [filled, empty] = fields(`
      <input name="city" value="Montevideo">
      <input name="country">`);

    expect(filled).toMatchObject({ filled: true });
    expect(empty).toMatchObject({ filled: false });
    expect(JSON.stringify(filled)).not.toContain('Montevideo');
  });

  it('skips hidden, disabled, read-only and button inputs', () => {
    expect(
      fields(`
        <input type="hidden" name="token">
        <input name="a" hidden>
        <div style="display: none"><input name="b"></div>
        <div style="visibility: hidden"><input name="c"></div>
        <input name="d" disabled>
        <fieldset disabled><input name="e"></fieldset>
        <input name="f" readonly>
        <input type="submit" value="Apply"><input type="button"><input type="reset"><input type="image">
        <button>Send</button>
        <input name="kept">`).map((field) => field.name),
    ).toEqual(['kept']);
  });

  it('lists select options without the empty placeholder', () => {
    const [field] = fields(`
      <label>Country <select name="country">
        <option value="">Choose…</option>
        <option value="uy">Uruguay</option>
        <option value="ar" selected>Argentina</option>
      </select></label>`);

    expect(field).toMatchObject({
      kind: 'select',
      label: 'Country',
      filled: true,
      options: [
        { value: 'uy', label: 'Uruguay' },
        { value: 'ar', label: 'Argentina' },
      ],
    });
  });

  it('reports a select on its empty placeholder as not filled', () => {
    expect(fields('<select name="s"><option value="">—</option><option value="a">A</option></select>')[0]).toMatchObject({
      filled: false,
    });
  });

  it('groups radios by name under the fieldset legend', () => {
    const { inspection, elements } = inspect(`
      <fieldset>
        <legend>Do you need visa sponsorship?</legend>
        <label><input type="radio" name="sponsor" value="yes" required> Yes</label>
        <label><input type="radio" name="sponsor" value="no"> No</label>
      </fieldset>`);

    expect(inspection.fields).toEqual([
      expect.objectContaining({
        id: 'f1',
        kind: 'radio-group',
        label: 'Do you need visa sponsorship?',
        name: 'sponsor',
        required: true,
        filled: false,
        options: [
          { value: 'yes', label: 'Yes' },
          { value: 'no', label: 'No' },
        ],
      }),
    ]);
    expect(elements.get('f1')).toHaveLength(2);
  });

  it('labels a radio group from its role="radiogroup" container and reports a checked one as filled', () => {
    const [field] = fields(`
      <span id="q">Willing to relocate?</span>
      <div role="radiogroup" aria-labelledby="q">
        <input type="radio" name="relocate" value="1" id="r1" checked><label for="r1">Yes</label>
        <input type="radio" name="relocate" value="0" id="r0"><label for="r0">No</label>
      </div>`);

    expect(field).toMatchObject({ kind: 'radio-group', label: 'Willing to relocate?', filled: true });
  });

  it('keeps a single checkbox on its own and groups checkboxes that share a name', () => {
    expect(
      fields(`
        <label><input type="checkbox" name="remote"> Open to remote work</label>
        <fieldset><legend>Languages</legend>
          <label><input type="checkbox" name="lang" value="en" checked> English</label>
          <label><input type="checkbox" name="lang" value="es"> Spanish</label>
        </fieldset>`),
    ).toEqual([
      expect.objectContaining({ kind: 'checkbox', label: 'Open to remote work', options: [], filled: false }),
      expect.objectContaining({ kind: 'checkbox-group', label: 'Languages', filled: true, options: expect.any(Array) }),
    ]);
  });

  it('marks passwords, codes, payment data and ID numbers as sensitive and does not read them', () => {
    const result = fields(`
      <input type="password" name="pw">
      <label>One-time code <input name="code" autocomplete="one-time-code" value="123456"></label>
      <input name="cc" autocomplete="cc-number">
      <label>Social Security Number <input name="x1"></label>
      <input name="passportNumber" value="AB123">
      <label>IBAN <input name="x2"></label>`);

    expect(result).toHaveLength(6);
    for (const field of result) expect(field).toMatchObject({ unsupported: 'sensitive', filled: null });
  });

  it('describes demographic questions like any other field (ADR 0010)', () => {
    const result = fields(`
      <label>Date of birth <input type="date" name="x2"></label>
      <label>Gender <select name="x3"><option value="f">F</option></select></label>
      <fieldset><legend>Are you a protected veteran?</legend>
        <label><input type="radio" name="vet" value="y"> Yes</label>
      </fieldset>
      <label>Do you have a disability? <input name="x5"></label>`);

    expect(result.map((field) => [field.kind, field.unsupported])).toEqual([
      ['date', null],
      ['select', null],
      ['radio-group', null],
      ['text', null],
    ]);
  });

  it('leaves consent to the user, as a checkbox or as a group with a consent option', () => {
    expect(
      fields(`
        <label><input type="checkbox" name="x4"> I agree to the Privacy Policy</label>
        <fieldset><legend>Data processing</legend>
          <label><input type="radio"> I consent</label>
        </fieldset>`),
    ).toEqual([
      expect.objectContaining({ kind: 'checkbox', unsupported: 'consent', filled: null }),
      expect.objectContaining({ kind: 'radio-group', unsupported: 'consent', filled: null, options: [] }),
    ]);
  });

  it('does not take ordinary words for denylisted ones', () => {
    expect(
      fields(`
        <label>Agency name <input name="agency"></label>
        <label>Notice period (short-term ok) <input name="notice"></label>
        <label>Tracking source <input name="trace"></label>
        <label>Years of Swift experience <input name="swift"></label>
        <label>Medical device experience <input name="md"></label>`).map((field) => field.unsupported),
    ).toEqual([null, null, null, null, null]);
  });

  it('marks file uploads and widgets it cannot drive as unsupported', () => {
    expect(
      fields(`
        <label>Resume <input type="file" name="resume"></label>
        <input name="day" aria-haspopup="dialog" aria-label="Start date">
        <input type="color" name="c"><input type="range" name="r"><input type="time" name="t">`).map((field) => [
        field.kind,
        field.unsupported,
        field.filled,
      ]),
    ).toEqual([
      ['text', 'file', null],
      ['text', 'widget', null],
      ['text', 'widget', null],
      ['text', 'widget', null],
      ['text', 'widget', null],
    ]);
  });

  it('describes autocompletes as comboboxes', () => {
    expect(
      fields(`
        <input name="loc" role="combobox" aria-label="Location" value="Montevideo">
        <input name="tz" aria-autocomplete="list" aria-label="Time zone">
        <input name="lang" aria-haspopup="listbox" aria-label="Language">`),
    ).toEqual([
      expect.objectContaining({ kind: 'combobox', label: 'Location', filled: true, unsupported: null, options: [] }),
      expect.objectContaining({ kind: 'combobox', label: 'Time zone', filled: false }),
      expect.objectContaining({ kind: 'combobox', label: 'Language', filled: false }),
    ]);
  });

  it('describes a Material UI select by the text before it, without its hidden input or its value', () => {
    const { inspection, elements } = inspect(`
      <div><p>Country*</p><div class="MuiFormControl-root"><label id="country-label"></label>
        <div class="MuiInputBase-root"><div role="combobox" aria-haspopup="listbox" aria-expanded="false" aria-labelledby="country-label country" id="country" tabindex="0"><span class="notranslate">​</span></div><input aria-hidden="true" tabindex="-1" class="MuiSelect-nativeInput" value=""></div></div></div>
      <div><p>Seniority</p><div><div role="combobox" aria-haspopup="listbox" aria-labelledby="seniority" id="seniority" tabindex="0">Senior</div><input aria-hidden="true" tabindex="-1" value="senior"></div></div>
      <div><p>Team</p><div role="button" aria-haspopup="listbox" aria-disabled="true" tabindex="0"></div></div>`);

    expect(inspection.fields).toEqual([
      expect.objectContaining({ id: 'f1', kind: 'combobox', label: 'Country', filled: false, required: true }),
      expect.objectContaining({ id: 'f2', kind: 'combobox', label: 'Seniority', filled: true }),
    ]);
    expect(elements.get('f1')?.[0]?.id).toBe('country');
  });

  it('keeps one field for a combobox wrapper with an input inside', () => {
    expect(
      fields('<div role="combobox" aria-haspopup="listbox"><input aria-autocomplete="list" aria-label="City"></div>'),
    ).toEqual([expect.objectContaining({ kind: 'combobox', label: 'City' })]);
  });

  it('keeps the element of every field for the later fill', () => {
    const { inspection, elements } = inspect('<input name="a"><textarea name="b"></textarea>');

    expect(inspection.fields.map((field) => field.id)).toEqual(['f1', 'f2']);
    expect(elements.get('f1')?.[0]?.getAttribute('name')).toBe('a');
    expect(elements.get('f2')?.[0]?.localName).toBe('textarea');
  });

  it('stops at the field limit and says so', () => {
    const { inspection } = inspect('<input>'.repeat(305));

    expect(inspection.fields).toHaveLength(300);
    expect(inspection.truncated).toBe(true);
  });

  it('shortens long labels, names and options to the schema bounds', () => {
    const long = 'x'.repeat(500);
    const { inspection } = inspect(
      `<label>${long} <select name="${long}"><option value="${long}">${long}</option></select></label>`,
    );

    expect(formInspectionSchema.safeParse(inspection).success).toBe(true);
  });
});

describe('inspectForm and fields people cannot see', () => {
  // A honeypot: people never fill it, so a form that finds it filled refuses the submission. It is
  // described, so the user sees it was found, but as hidden: never filled, its value never read.
  it('describes a text field moved off the screen and 1 px wide as hidden', () => {
    const found = fields(`
      <label>Role <input name="role"></label>
      <div aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px;overflow:hidden">
        <input type="text" id="role_1l1h" tabindex="-1" autocomplete="off" name="role_1l1h" value="Frontend Engineer">
      </div>`);
    expect(found.map(({ name, unsupported, filled, options }) => ({ name, unsupported, filled, options }))).toEqual([
      { name: 'role', unsupported: null, filled: false, options: [] },
      { name: 'role_1l1h', unsupported: 'hidden', filled: null, options: [] },
    ]);
    expect(formInspectionSchema.safeParse({ origin: 'https://example.com', fields: found, truncated: false }).success).toBe(true);
  });

  it.each([
    ['moved off the screen', '<div style="position:absolute;left:-9999px"><input name="trap"></div>'],
    ['moved above the page', '<input name="trap" style="position:absolute;top:-5000px">'],
    ['1 px in size', '<input name="trap" style="width:1px;height:1px">'],
    ['transparent', '<div style="opacity:0"><textarea name="trap"></textarea></div>'],
  ])('describes a text field %s as hidden', (_, html) => {
    expect(fields(`<input name="visible">${html}`).map((field) => [field.name, field.unsupported])).toEqual([
      ['visible', null],
      ['trap', 'hidden'],
    ]);
  });

  it('leaves out a field inside aria-hidden that is drawn on the screen, as behind an open dialog', () => {
    expect(
      fields('<input name="visible"><div aria-hidden="true"><input name="behind"></div>').map((field) => field.name),
    ).toEqual(['visible']);
  });

  it('keeps a radio drawn over a transparent native input, as styled radios are', () => {
    expect(
      fields(`
        <fieldset><legend>Remote?</legend>
          <label><input type="radio" name="remote" value="yes" style="opacity:0;width:1px;height:1px"> Yes</label>
          <label><input type="radio" name="remote" value="no" style="opacity:0;width:1px;height:1px"> No</label>
        </fieldset>`),
    ).toMatchObject([{ kind: 'radio-group', name: 'remote', unsupported: null }]);
  });
});

/**
 * The fields of a Manatal application form (careers-page.com, 2026-12-19), cut down: the page draws
 * them in an open shadow root, with labels marked by a star and a consent checkbox drawn as a button.
 */
const SHADOW_FORM = `<form>
  <div><label for="a1"><p>What is your full name?<span>*</span></p></label><div><input id="a1" placeholder="Your full name*"></div></div>
  <div><label for="a2"><p>What is your current location?<span>*</span></p></label><div><input id="a2" autocomplete="off" placeholder="Select location"></div></div>
  <div><label for="a3"><p>Nationalities</p></label><button id="a3" type="button" aria-haspopup="menu" aria-expanded="false"><span></span></button></div>
  <div><input style="display: none" accept=".pdf" type="file"><label for="a4"><p>Resume<span>*</span></p></label><input id="a4" placeholder="Select the attachment" readonly><div role="button" tabindex="0">Browse</div></div>
  <div><label><p>What is your phone number?<span>*</span></p></label><div><div><button type="button"><span>US</span></button></div><div><div><input id="a5" autocomplete="tel" type="phone"></div></div></div></div>
  <div><label for="a6"><p>What is your email address?<span>*</span></p></label><div><input id="a6" placeholder="olivia@example.com"></div></div>
  <div><label for="a7"><p>Currency</p></label><button type="button" role="combobox" aria-expanded="false" id="a7"><span>US Dollar</span></button><select aria-hidden="true" tabindex="-1"><option value="USD" selected>USD</option></select></div>
  <div><button type="button" role="checkbox" aria-checked="false" value="on"></button><input aria-hidden="true" tabindex="-1" type="checkbox" value="on"><span>I agree to the <a href="/t">terms and conditions</a> &amp; <a href="/p">privacy policy</a></span></div>
  <button disabled>Apply now</button>
</form>`;

describe('inspectForm in a shadow root', () => {
  const inShadow = (html: string, around = '<div id="root"></div>') => {
    document.body.innerHTML = around;
    const host = document.getElementById('root') as HTMLElement;
    host.attachShadow({ mode: 'open' }).innerHTML = html;
    return inspectForm(document);
  };

  it('finds the fields a page draws in an open shadow root, a starred label making a field required', () => {
    const { inspection, elements } = inShadow(SHADOW_FORM);

    expect(formInspectionSchema.parse(inspection)).toEqual(inspection);
    expect(inspection.fields.map(({ kind, label, required, unsupported }) => [kind, label, required, unsupported])).toEqual([
      ['text', 'What is your full name?', true, null],
      ['text', 'What is your current location?', true, null],
      ['combobox', 'Nationalities', false, 'widget'],
      ['text', 'What is your phone number?', true, null],
      ['text', 'What is your email address?', true, null],
      ['combobox', 'Currency', false, null],
      ['checkbox', 'I agree to the terms and conditions & privacy policy', false, 'consent'],
    ]);
    expect(elements.get('f1')?.[0]?.id).toBe('a1');
  });

  it('leaves out a shadow root hidden from people, and a menu button without a label', () => {
    expect(inShadow(SHADOW_FORM, '<div aria-hidden="true"><div id="root"></div></div>').inspection.fields).toEqual([]);
    expect(inShadow('<button type="button" aria-haspopup="menu">Share</button>').inspection.fields).toEqual([]);
  });
});

describe('inspectForm labels', () => {
  it('names a checkbox drawn as a button by the text right after it', () => {
    expect(
      fields(
        '<div><button type="button" role="checkbox" aria-checked="false"></button><span>Send me job alerts</span></div>',
      ).map(({ label, unsupported }) => [label, unsupported]),
    ).toEqual([['Send me job alerts', null]]);
  });
});
