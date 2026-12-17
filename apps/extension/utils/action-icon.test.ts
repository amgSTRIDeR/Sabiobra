import { describe, expect, it } from 'vitest';
import { PULSE_SCALES, wantsAttention } from './action-icon';

describe('wantsAttention', () => {
  it('calls for a click on the icon only while the panel is open on a tab it cannot read', () => {
    expect(wantsAttention({ panelOpen: true, hasAccess: false })).toBe(true);
    expect(wantsAttention({ panelOpen: true, hasAccess: true })).toBe(false);
    expect(wantsAttention({ panelOpen: false, hasAccess: false })).toBe(false);
  });
});

describe('PULSE_SCALES', () => {
  it('breathes in and comes back to the full icon', () => {
    expect(Math.min(...PULSE_SCALES)).toBeGreaterThanOrEqual(0.8);
    expect(Math.max(...PULSE_SCALES)).toBeLessThanOrEqual(1);
    expect(PULSE_SCALES.at(-1)).toBe(1);
  });
});
