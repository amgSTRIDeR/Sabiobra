import type { SkillIcon as Icon } from '@sabiobra/contracts';
import type { ReactNode } from 'react';

/** The name of each icon, for the picker and screen readers. */
export const SKILL_ICON_LABEL: Record<Icon, string> = {
  target: 'Fit check',
  scale: 'Compare',
  doc: 'CV',
  person: 'Profile CV',
  envelope: 'Letter',
  bubble: 'Message',
  pen: 'Write',
  question: 'Answer',
  briefcase: 'Job',
  handshake: 'Intro',
  checklist: 'Checklist',
  spark: 'Polish',
  bolt: 'Quick',
  globe: 'Language',
  compass: 'Explore',
  rocket: 'Startup',
  star: 'Favourite',
  flag: 'Priority',
  bird: 'Sabiobra',
  code: 'Tech',
};

/** One line set on a 24 px grid with a 1.8 stroke (canvas page "Skills"). */
const SHAPES: Record<Icon, ReactNode> = {
  target: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="1" fill="currentColor" />
    </>
  ),
  scale: (
    <>
      <path d="M12 4v16M7 20h10M5 7h14" />
      <path d="M5 7l-2.5 6a2.5 2.5 0 0 0 5 0L5 7zM19 7l-2.5 6a2.5 2.5 0 0 0 5 0L19 7z" />
    </>
  ),
  doc: (
    <>
      <path d="M7 3h7l4 4v14H7z" />
      <path d="M14 3v4h4M10 11h5M10 14.5h5M10 18h3" />
    </>
  ),
  person: (
    <>
      <path d="M6 3h12v18H6z" />
      <circle cx="12" cy="9.5" r="2.5" />
      <path d="M8.5 16.5a3.5 3.5 0 0 1 7 0" />
    </>
  ),
  envelope: (
    <>
      <rect x="3" y="5.5" width="18" height="13" rx="2" />
      <path d="M3.5 7l8.5 6 8.5-6" />
    </>
  ),
  bubble: <path d="M4 5h16v11H10l-4 3.5V16H4z" />,
  pen: (
    <>
      <path d="M15.5 4.5l4 4L9 19H5v-4z" />
      <path d="M13.5 6.5l4 4" />
    </>
  ),
  question: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M9.6 9.6a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.6M12 17v.1" />
    </>
  ),
  briefcase: (
    <>
      <rect x="3" y="7.5" width="18" height="12" rx="2" />
      <path d="M9 7.5V5.5h6v2M3 12.5h18" />
    </>
  ),
  handshake: (
    <>
      <path d="M3 11l4-4 5 3 5-3 4 4" />
      <path d="M7 13l3.5 3.5a1.5 1.5 0 0 0 2.1 0L17 12" />
      <path d="M3 11l4 4M21 11l-4 4" />
    </>
  ),
  checklist: (
    <>
      <path d="M10 7h10M10 12h10M10 17h10" />
      <path d="M3.5 7l1.5 1.5L7.5 6M3.5 12l1.5 1.5 2.5-2.5M3.5 17l1.5 1.5 2.5-2.5" />
    </>
  ),
  spark: (
    <>
      <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />
      <path d="M18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z" />
    </>
  ),
  bolt: <path d="M13 3L5 13.5h6L10 21l9-11h-6z" />,
  globe: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M3.5 12h17M12 3.5c2.5 2.6 2.5 14.4 0 17M12 3.5c-2.5 2.6-2.5 14.4 0 17" />
    </>
  ),
  compass: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M15.5 8.5l-2 5-5 2 2-5z" />
    </>
  ),
  rocket: (
    <>
      <path d="M12 3c3 2 4.5 5 4.5 9L14 16h-4l-2.5-4C7.5 8 9 5 12 3z" />
      <circle cx="12" cy="9.5" r="1.5" />
      <path d="M10 16l-1.5 4M14 16l1.5 4" />
    </>
  ),
  star: <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z" />,
  flag: <path d="M5 21V4M5 4h11l-2 4 2 4H5" />,
  bird: (
    <>
      <path d="M4 14c3-1 5-4 6-7 1.5 2 4 3 6 2.5L20 8l-1.5 3.5C17 16 13 18.5 8 18.5H4z" />
      <circle cx="14.6" cy="8.6" r=".6" fill="currentColor" />
    </>
  ),
  code: <path d="M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5M13.5 5l-3 14" />,
};

/** A skill's icon, drawn in the current colour; decorative, since the skill's name is beside it. */
export function SkillIcon(props: { icon: Icon; size?: number }) {
  const size = props.size ?? 22;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {SHAPES[props.icon]}
    </svg>
  );
}
