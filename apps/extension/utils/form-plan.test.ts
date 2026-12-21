import { EMPTY_FORM_CARD, type FormCard, type FormField, type FormInspection } from '@sabiobra/contracts';
import { describe, expect, it } from 'vitest';
import { keyOfField, planFill } from './form-plan';

const card: FormCard = {
  fullName: 'Jordan Alex Rivera',
  email: 'jordan@example.com',
  phone: '+598 99 123 456',
  links: [
    { label: 'LinkedIn', url: 'https://www.linkedin.com/in/example' },
    { label: 'Code', url: 'https://github.com/example' },
    { label: 'Portfolio', url: 'https://example.dev' },
  ],
  city: 'Montevideo',
  country: 'Uruguay',
  workAuthorization: 'Uruguayan citizen',
  needsSponsorship: 'no',
  willingToRelocate: 'yes',
  noticePeriod: '1 month',
  availableFrom: '2027-02-01',
  salaryExpectation: 'USD 5,000 per month',
  custom: [],
  hidden: [],
};

let next = 0;
function field(overrides: Partial<FormField>): FormField {
  next += 1;
  return {
    id: `f${next}`,
    kind: 'text',
    label: '',
    name: '',
    autocomplete: '',
    placeholder: '',
    required: false,
    maxLength: null,
    options: [],
    filled: false,
    unsupported: null,
    ...overrides,
  };
}

const inspection = (fields: FormField[]): FormInspection => ({ origin: 'https://jobs.example.com', fields, truncated: false });
const planOf = (overrides: Partial<FormField>, from: FormCard = card) => planFill(inspection([field(overrides)]), from)[0];
const yesNo = [
  { value: 'Y', label: 'Yes' },
  { value: 'N', label: 'No' },
];

describe('keyOfField', () => {
  it.each([
    [{ autocomplete: 'given-name' }, 'firstName'],
    [{ autocomplete: 'section-a billing family-name' }, 'lastName'],
    [{ autocomplete: 'name', label: 'Company name' }, 'fullName'],
    [{ autocomplete: 'tel-national' }, 'phone'],
    [{ autocomplete: 'address-level2' }, 'city'],
    [{ autocomplete: 'country-name' }, 'country'],
    [{ label: 'First name' }, 'firstName'],
    // A placeholder that gives examples under a question of its own is not what the field asks for.
    [
      {
        kind: 'textarea' as const,
        label: 'Show us a product you find beautiful. Why? Taste is non-negotiable. We want your real opinions. 800 left',
        placeholder: 'Pick anything (software, hardware, a website, an object) and explain what makes it good.',
      },
      null,
    ],
    [{ placeholder: 'LinkedIn profile URL' }, 'linkedin'],
    [{ label: 'Surname' }, 'lastName'],
    [{ label: 'Full legal name' }, 'fullName'],
    [{ label: 'Name' }, 'fullName'],
    [{ label: 'E-mail address' }, 'email'],
    [{ label: 'Mobile number' }, 'phone'],
    [{ label: 'LinkedIn profile' }, 'linkedin'],
    [{ name: 'githubUrl' }, 'github'],
    [{ label: 'Portfolio or personal website' }, 'website'],
    [{ label: 'City' }, 'city'],
    [{ label: 'Country of residence' }, 'country'],
    [{ label: 'Current location' }, 'location'],
    [{ label: 'Are you legally authorized to work in the US?' }, 'workAuthorization'],
    [{ label: 'Will you now or in the future require visa sponsorship?' }, 'needsSponsorship'],
    [{ label: 'Are you willing to relocate?' }, 'willingToRelocate'],
    [{ label: 'Are you available to relocate?' }, 'willingToRelocate'],
    [{ label: 'Are you legally authorized to work in the country where you are applying?' }, 'workAuthorization'],
    [{ label: 'Are you willing to relocate to another city?' }, 'willingToRelocate'],
    [{ label: 'What country are you located in?' }, 'country'],
    [{ label: 'Notice period' }, 'noticePeriod'],
    [{ label: 'Earliest start date' }, 'availableFrom'],
    [{ label: 'Availability' }, 'availableFrom'],
    [{ label: 'When are you available to start?' }, 'availableFrom'],
    [{ label: 'Desired salary' }, 'salaryExpectation'],
    [{ label: '', name: 'candidate_email', placeholder: 'Email' }, 'email'],
  ])('maps %o to %s', (overrides, key) => {
    expect(keyOfField(field(overrides))).toBe(key);
  });

  it.each([
    [{ label: 'Company name' }],
    [{ label: 'Referrer email' }],
    [{ label: 'Emergency contact phone' }],
    [{ label: 'Hiring manager name' }],
    [{ label: 'Country of citizenship' }],
    [{ label: 'Are you available for occasional travel to client sites as needed?' }],
    [{ label: 'Are you available to work overtime?' }],
    [{ label: 'Why do you want to work here?' }],
    [{ autocomplete: 'off', label: 'Anything else?' }],
  ])('leaves %o unmapped', (overrides) => {
    expect(keyOfField(field(overrides))).toBeNull();
  });
});

describe('planFill with own fields', () => {
  const own: FormCard = {
    ...card,
    custom: [
      { label: 'Instagram handle', value: '@robin.paints' },
      { label: 'Gallery', value: 'Sala Norte' },
      { label: 'Medium', value: 'Oil' },
    ],
  };

  it('fills a field labelled as an own field and ticks it', () => {
    expect(planOf({ label: 'Instagram handle' }, own)).toMatchObject({ value: '@robin.paints', status: 'ready', selected: true });
  });

  it('reads the label in any case and without punctuation, or by the field name', () => {
    expect(planOf({ label: 'INSTAGRAM HANDLE:*' }, own)).toMatchObject({ value: '@robin.paints', selected: true });
    expect(planOf({ name: 'instagram_handle' }, own)).toMatchObject({ value: '@robin.paints', selected: true });
  });

  it('proposes an own field whose label is part of a question, unticked for a check', () => {
    expect(planOf({ label: 'Which gallery represents you?' }, own)).toMatchObject({
      value: 'Sala Norte',
      status: 'ready',
      selected: false,
    });
  });

  it('takes the one option that says the value', () => {
    const options = [
      { value: 'oil', label: 'Oil' },
      { value: 'acrylic', label: 'Acrylic' },
    ];
    expect(planOf({ kind: 'select', label: 'Medium', options }, own)).toMatchObject({ value: 'oil', status: 'ready' });
    expect(planOf({ kind: 'select', label: 'Medium', options: options.slice(1) }, own)).toMatchObject({
      value: null,
      status: 'needs_input',
    });
  });

  it('leaves the card fields first: an own field never takes their place', () => {
    const named: FormCard = { ...own, custom: [{ label: 'Email', value: 'other@example.com' }] };
    expect(planOf({ label: 'Email', kind: 'email' }, named)).toMatchObject({ key: 'email', value: 'jordan@example.com' });
  });

  it('reads labels in any language, accents included', () => {
    const local: FormCard = {
      ...card,
      custom: [
        { label: 'Galería', value: 'Sala Norte' },
        { label: 'Ссылка на Behance', value: 'https://www.behance.net/robin' },
      ],
    };
    expect(planOf({ label: 'Galería:' }, local)).toMatchObject({ value: 'Sala Norte', selected: true });
    expect(planOf({ label: 'Ссылка на Behance *' }, local)).toMatchObject({
      value: 'https://www.behance.net/robin',
      selected: true,
    });
    expect(planOf({ label: 'Galer' }, local)).toMatchObject({ status: 'needs_input' });
    const cyrillic: FormCard = {
      ...card,
      custom: [
        { label: 'Гражданство', value: 'Уругвай' },
        { label: 'Псевдоним', value: 'Robin' },
      ],
    };
    expect(planOf({ label: 'Гражданство' }, cyrillic)).toMatchObject({ value: 'Уругвай', selected: true });
    expect(planOf({ label: 'Ваш псевдоним художника' }, cyrillic)).toMatchObject({ value: 'Robin', selected: false });
  });

  it('never matches a word inside another word', () => {
    expect(
      planOf({ label: 'Mediums and techniques used in the gallery-scale work' }, { ...own, custom: [own.custom[2]!] }),
    ).toMatchObject({
      status: 'needs_input',
    });
  });
});

describe('planFill', () => {
  it('proposes card values for text fields and selects them', () => {
    expect(planOf({ kind: 'email', label: 'Email' })).toEqual({
      fieldId: expect.any(String),
      key: 'email',
      value: 'jordan@example.com',
      status: 'ready',
      sensitive: false,
      selected: true,
    });
  });

  it('derives first and last names, links and the location', () => {
    const plans = planFill(
      inspection([
        field({ label: 'First name' }),
        field({ label: 'Last name' }),
        field({ kind: 'url', label: 'LinkedIn' }),
        field({ kind: 'url', label: 'GitHub' }),
        field({ kind: 'url', label: 'Website' }),
        field({ label: 'Location' }),
      ]),
      card,
    );

    expect(plans.map((plan) => plan.value)).toEqual([
      'Jordan',
      'Alex Rivera',
      'https://www.linkedin.com/in/example',
      'https://github.com/example',
      'https://example.dev',
      'Montevideo, Uruguay',
    ]);
  });

  it('marks a field needs_input when the card has no value for it', () => {
    expect(planOf({ label: 'Phone' }, EMPTY_FORM_CARD)).toMatchObject({
      key: 'phone',
      value: null,
      status: 'needs_input',
      selected: false,
    });
    expect(planOf({ label: 'Website' }, { ...card, links: [] })).toMatchObject({ status: 'needs_input' });
  });

  it('marks free-text questions needs_input', () => {
    expect(planOf({ kind: 'textarea', label: 'Why do you want to join?' })).toMatchObject({
      key: null,
      status: 'needs_input',
      selected: false,
    });
  });

  it('passes unsupported fields through without a value', () => {
    expect(planOf({ label: 'Password', unsupported: 'sensitive', filled: null })).toMatchObject({
      key: null,
      value: null,
      status: 'unsupported',
      selected: false,
    });
  });

  it('marks a demographic question as sensitive even without a key', () => {
    for (const label of [
      'Gender',
      'Are you a protected veteran?',
      'Do you have a disability?',
      'Race / Ethnicity',
      'Date of birth',
    ]) {
      expect(planOf({ kind: 'select', label, options: [{ value: 'd', label: 'Decline to answer' }] })).toMatchObject({
        key: null,
        sensitive: true,
        selected: false,
      });
    }
    expect(planOf({ label: 'Agency name' })).toMatchObject({ sensitive: false });
  });

  it('proposes sensitive keys without selecting them', () => {
    expect(planOf({ label: 'Notice period' })).toMatchObject({
      value: '1 month',
      status: 'ready',
      sensitive: true,
      selected: false,
    });
  });

  it('proposes a value for a filled field without selecting it', () => {
    expect(planOf({ label: 'City', filled: true })).toMatchObject({ value: 'Montevideo', status: 'ready', selected: false });
  });

  it('picks the matching option of a select or radio group by its label or value', () => {
    expect(planOf({ kind: 'radio-group', label: 'Do you require sponsorship?', options: yesNo })).toMatchObject({
      value: 'N',
      status: 'ready',
    });
    expect(
      planOf({
        kind: 'select',
        label: 'Willing to relocate',
        options: [
          { value: 'true', label: 'Yes, I am' },
          { value: 'false', label: 'No' },
        ],
      }),
    ).toMatchObject({ value: 'true' });
    expect(
      planOf({
        kind: 'select',
        label: 'Country',
        options: [
          { value: 'AR', label: 'Argentina' },
          { value: 'UY', label: 'uruguay' },
        ],
      }),
    ).toMatchObject({ value: 'UY', selected: true });
  });

  it('answers a Yes or No question with the first word of a card text', () => {
    const yesNo = [
      { value: 'Yes', label: 'Yes' },
      { value: 'No', label: 'No' },
    ];
    const label = 'Are you legally authorized to work in the country where you are applying?';
    const authorized = { ...card, workAuthorization: 'Yes in Uruguay' };
    const plan = (overrides: Partial<FormField>, withCard = authorized) =>
      planFill({ origin: 'https://jobs.example.com', fields: [field(overrides)], truncated: false }, withCard)[0];

    expect(plan({ kind: 'combobox', label, options: yesNo })).toMatchObject({ key: 'workAuthorization', value: 'Yes' });
    expect(plan({ kind: 'radio-group', label, options: yesNo })).toMatchObject({ value: 'Yes' });
    expect(plan({ kind: 'combobox', label })).toMatchObject({ value: 'Yes' });
    expect(plan({ kind: 'select', label, options: yesNo }, { ...card, workAuthorization: 'No, I need a visa' })).toMatchObject({
      value: 'No',
    });
    // Without a leading Yes or No the text says nothing a Yes or No option could hold.
    expect(plan({ kind: 'select', label, options: yesNo }, { ...card, workAuthorization: 'Uruguayan citizen' })).toMatchObject({
      value: null,
    });
    // A field that takes text keeps the whole answer.
    expect(plan({ kind: 'text', label })).toMatchObject({ value: 'Yes in Uruguay' });
  });

  it('picks from the options of a custom select once they were read', () => {
    const options = [
      { value: 'Yes, I will need it', label: 'Yes, I will need it' },
      { value: 'No, I will not', label: 'No, I will not' },
    ];
    expect(planOf({ kind: 'combobox', label: 'Do you require sponsorship?', options })).toMatchObject({
      value: 'No, I will not',
    });
    expect(planOf({ kind: 'combobox', label: 'Country', options: [{ value: 'Brazil', label: 'Brazil' }] })).toMatchObject({
      value: null,
      status: 'needs_input',
    });
  });

  it('proposes the text of the option to choose for a custom select', () => {
    expect(planOf({ kind: 'combobox', label: 'Country' })).toMatchObject({ value: 'Uruguay', status: 'ready' });
    expect(planOf({ kind: 'combobox', label: 'Do you require sponsorship?' })).toMatchObject({ value: 'No' });
    expect(planOf({ kind: 'combobox', label: 'Location' })).toMatchObject({ value: 'Montevideo, Uruguay' });
  });

  it('marks a choice needs_input when no option matches the card', () => {
    expect(planOf({ kind: 'select', label: 'Country', options: [{ value: 'AR', label: 'Argentina' }] })).toMatchObject({
      value: null,
      status: 'needs_input',
    });
    // Free text in the card cannot answer a yes or no question.
    expect(planOf({ kind: 'radio-group', label: 'Are you authorized to work in Canada?', options: yesNo })).toMatchObject({
      status: 'needs_input',
    });
  });

  it('checks a single checkbox for a yes and leaves it for a no', () => {
    expect(planOf({ kind: 'checkbox', label: 'I am willing to relocate' })).toMatchObject({ value: 'checked', status: 'ready' });
    expect(planOf({ kind: 'checkbox', label: 'I require visa sponsorship' })).toMatchObject({
      value: null,
      status: 'needs_input',
    });
  });

  it('fills a date field only from a date and a number field with the one number of the value', () => {
    expect(planOf({ kind: 'date', label: 'Available from' })).toMatchObject({ value: '2027-02-01', status: 'ready' });
    expect(planOf({ kind: 'number', label: 'Expected salary' })).toMatchObject({ value: '5000', status: 'ready' });
    expect(planOf({ kind: 'number', label: 'Expected salary' }, { ...card, salaryExpectation: '60-70k' })).toMatchObject({
      value: null,
      status: 'needs_input',
    });
    expect(planOf({ kind: 'number', label: 'Expected salary' }, { ...card, salaryExpectation: 'EUR 4.500,50' })).toMatchObject({
      value: null,
    });
    expect(planOf({ kind: 'number', label: 'Expected salary' }, { ...card, salaryExpectation: '60000' })).toMatchObject({
      value: '60000',
    });
    expect(planOf({ kind: 'email', label: 'Phone' })).toMatchObject({ status: 'needs_input' });
  });

  it('maps a long salary question that names the currency', () => {
    expect(
      keyOfField(
        field({
          label:
            'In your LOCAL CURRENCY, what is your desired gross salary (Gross salary means before taxes and withholding application)?',
        }),
      ),
    ).toBe('salaryExpectation');
  });

  it('marks a value longer than the field allows needs_input', () => {
    expect(planOf({ label: 'Email', maxLength: 10 })).toMatchObject({ value: null, status: 'needs_input' });
  });

  it('keeps the order of the inspection', () => {
    const fields = [field({ label: 'Email' }), field({ label: 'Cover letter', kind: 'textarea' })];
    expect(planFill(inspection(fields), card).map((plan) => plan.fieldId)).toEqual(fields.map((each) => each.id));
  });
});
