import { describe, expect, it } from 'vitest';
import { type FormField, formInspectionSchema } from './form-fields';

const field: FormField = {
  id: 'f1',
  kind: 'email',
  label: 'Email',
  name: 'email',
  autocomplete: 'email',
  placeholder: '',
  required: true,
  maxLength: null,
  options: [],
  filled: false,
  unsupported: null,
};

describe('formInspectionSchema', () => {
  it('accepts an inspection', () => {
    const inspection = { origin: 'https://jobs.example.com', fields: [field], truncated: false };
    expect(formInspectionSchema.parse(inspection)).toEqual(inspection);
  });

  it('rejects duplicate field ids', () => {
    const inspection = { origin: 'https://jobs.example.com', fields: [field, field], truncated: false };
    expect(formInspectionSchema.safeParse(inspection).success).toBe(false);
  });

  it('rejects an unsupported field that reports whether it is filled', () => {
    const fields = [{ ...field, unsupported: 'sensitive', filled: false }];
    expect(formInspectionSchema.safeParse({ origin: 'https://a.example', fields, truncated: false }).success).toBe(false);
  });

  it('rejects a field carrying a value', () => {
    const fields = [{ ...field, value: 'jordan@example.com' }];
    expect(formInspectionSchema.safeParse({ origin: 'https://a.example', fields, truncated: false }).success).toBe(false);
  });
});
