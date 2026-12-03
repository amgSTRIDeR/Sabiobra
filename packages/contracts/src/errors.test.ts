import { describe, expect, it } from 'vitest';
import { SchemaInvalidError } from './errors';

describe('SchemaInvalidError', () => {
  it('carries the SCHEMA_INVALID code and is repairable by default', () => {
    const error = new SchemaInvalidError('The answer is not JSON');

    expect(error).toMatchObject({ name: 'SchemaInvalidError', code: 'SCHEMA_INVALID', repairable: true });
    expect(error.message).toBe('The answer is not JSON');
  });

  it('can be marked as not repairable and keeps its cause', () => {
    const cause = new Error('detail');

    expect(new SchemaInvalidError('cut off', { repairable: false, cause })).toMatchObject({ repairable: false, cause });
  });
});
