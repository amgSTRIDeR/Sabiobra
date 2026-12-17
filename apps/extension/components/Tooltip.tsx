import { cloneElement, useId, useLayoutEffect, useRef, useState, type ReactElement } from 'react';
import { tooltipPosition } from '@/utils/tooltip-position';

/**
 * The panel's own tooltip instead of the browser's title: in the panel's colours, easing in a little
 * after the pointer or the focus comes to its anchor, and kept inside the panel. A disabled button
 * gets no pointer events (`pointer-events: none` in the CSS), so its wrapper still shows why it is off.
 */
export function Tooltip(props: { text: string | null; children: ReactElement<{ 'aria-describedby'?: string }> }) {
  const { text, children } = props;
  const id = useId();
  const anchor = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);

  // Measured when it opens: the anchor may have moved since, and the text decides the size.
  useLayoutEffect(() => {
    if (!open || anchor.current === null || tip.current === null) return;
    setPosition(
      tooltipPosition(
        anchor.current.getBoundingClientRect(),
        { width: tip.current.offsetWidth, height: tip.current.offsetHeight },
        { width: window.innerWidth, height: window.innerHeight },
      ),
    );
  }, [open]);

  if (text === null) return children;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the wrapper only shows the tooltip; the child stays the control, and a disabled one gets no pointer events itself.
    <span
      ref={anchor}
      className="tooltip-anchor"
      onPointerEnter={() => setOpen(true)}
      onPointerLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      {cloneElement(children, { 'aria-describedby': id })}
      <span
        ref={tip}
        id={id}
        role="tooltip"
        className="tooltip"
        data-open={open && position !== null ? '' : undefined}
        style={position ?? undefined}
      >
        {text}
      </span>
    </span>
  );
}
