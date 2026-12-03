import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import './index';

describe('zod configuration', () => {
  it('disables code generation so validation never probes eval under the MV3 CSP', () => {
    expect(z.config().jitless).toBe(true);
  });
});
