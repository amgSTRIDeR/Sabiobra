/** Space kept between a tooltip and its anchor, and between a tooltip and the edges of the panel. */
const GAP = 6;
const EDGE = 8;

/**
 * Where a tooltip goes, in viewport pixels: under its anchor from the anchor's left edge, moved left
 * to stay inside the panel, and above the anchor when there is no room below.
 */
export function tooltipPosition(
  anchor: { left: number; top: number; bottom: number },
  size: { width: number; height: number },
  viewport: { width: number; height: number },
): { left: number; top: number } {
  const left = Math.max(EDGE, Math.min(anchor.left, viewport.width - size.width - EDGE));
  const below = anchor.bottom + GAP;
  const top = below + size.height > viewport.height - EDGE ? anchor.top - GAP - size.height : below;
  return { left, top };
}
