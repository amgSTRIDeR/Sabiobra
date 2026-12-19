/** Six dots: the handle an item is dragged by. */
export function GripIcon(props: { size?: number }) {
  const scale = props.size ?? 1;
  return (
    <svg width={10 * scale} height={14 * scale} viewBox="0 0 10 14" aria-hidden="true">
      {[2, 7, 12].flatMap((y) => [2.5, 7.5].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.3" fill="currentColor" />))}
    </svg>
  );
}
