import { describe, expect, it } from 'vitest';
import { tooltipPosition } from './tooltip-position';

const viewport = { width: 360, height: 600 };
const size = { width: 200, height: 40 };

describe('tooltipPosition', () => {
  it('puts the tooltip under its anchor, from its left edge', () => {
    expect(tooltipPosition({ left: 20, top: 100, bottom: 130 }, size, viewport)).toEqual({ left: 20, top: 136 });
  });

  it('keeps it inside the panel when the anchor is near the right edge', () => {
    expect(tooltipPosition({ left: 300, top: 100, bottom: 130 }, size, viewport)).toEqual({ left: 152, top: 136 });
  });

  it('puts it above the anchor when there is no room below', () => {
    expect(tooltipPosition({ left: 20, top: 560, bottom: 590 }, size, viewport)).toEqual({ left: 20, top: 514 });
  });
});
