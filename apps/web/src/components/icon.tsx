/** Tray's line icons (prism-design/directions/shared.js), drawn at 24 and sized by CSS. Decorative only. */
const PATHS = {
  compose: <path d="M19.5 12.5v7h-15v-15h7M10 14l.8-3.2L18 3.5l2.5 2.5-7.3 7.2z" />,
  sidebar: <path d="M3.5 5h17v14h-17zM9.5 5v14" />,
  back: <path d="M15 4.5 7.5 12l7.5 7.5" />,
  forward: <path d="m9 4.5 7.5 7.5L9 19.5" />,
  send: <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" />,
  stop: <rect x="7" y="7" width="10" height="10" rx="2.5" fill="currentColor" stroke="none" />,
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2.5" />
      <path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  latest: <path d="M12 5v14M5.5 12.5 12 19l6.5-6.5" />,
  down: <path d="m6 9 6 6 6-6" />,
  more: (
    <g fill="currentColor" stroke="none">
      <circle cx="5.5" cy="12" r="1.4" />
      <circle cx="12" cy="12" r="1.4" />
      <circle cx="18.5" cy="12" r="1.4" />
    </g>
  ),
  flag: <path d="M5 21V4M5 4.5h12l-2.5 4 2.5 4H5" />,
  retry: <path d="M4 12a8 8 0 1 0 2.6-5.9M4 4.5V9h4.5" />,
  plus: <path d="M12 5v14M5 12h14" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  threads: <path d="M4 7h16M4 12h16M4 17h10" />,
  /** A suggestion goes into the tray. */
  into: <path d="M17 7 7 17M7 9v8h8" />,
  prism: <path d="M12 4.5 20.5 19h-17Z" />,
  person: (
    <>
      <circle cx="12" cy="8.5" r="3.5" />
      <path d="M5 19.5c1.2-3.1 3.8-4.7 7-4.7s5.8 1.6 7 4.7" />
    </>
  ),
  /** This row opens a menu, above or below it. */
  updown: <path d="m8 9.5 4-4 4 4M8 14.5l4 4 4-4" />,
  alert: (
    <>
      <path d="M12 3.5 21.5 20h-19zM12 9.5v5" />
      <circle cx="12" cy="17.3" r="1.1" fill="currentColor" stroke="none" />
    </>
  ),
} as const;

export type IconName = keyof typeof PATHS;

export function Icon(props: { name: IconName; small?: boolean }) {
  return (
    <svg
      className={props.small ? "icon small" : "icon"}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[props.name]}
    </svg>
  );
}
