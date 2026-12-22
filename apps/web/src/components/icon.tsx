/** The design's line icons (prism-design/prism.js), drawn at 24 and sized by CSS. Decorative only. */
const PATHS = {
  compose: <path d="M19.5 12.5v7h-15v-15h7M10 14l.8-3.2L18 3.5l2.5 2.5-7.3 7.2z" />,
  sidebar: <path d="M3.5 5h17v14h-17zM9.5 5v14" />,
  back: <path d="M15 4.5 7.5 12l7.5 7.5" />,
  send: <path d="M12 19.5v-15M5.5 11 12 4.5l6.5 6.5" />,
  stop: <rect x="6.5" y="6.5" width="11" height="11" rx="1.5" fill="currentColor" stroke="none" />,
  copy: <path d="M8.5 8.5h11v11h-11zM15.5 8.5v-4h-11v11h4" />,
  check: <path d="m4.5 12.5 5 5 10-11" />,
  latest: <path d="M12 4v14M6 12.5l6 6 6-6" />,
  down: <path d="m6 9.5 6 6 6-6" />,
  more: (
    <g fill="currentColor" stroke="none">
      <circle cx="5" cy="12" r="1.7" />
      <circle cx="12" cy="12" r="1.7" />
      <circle cx="19" cy="12" r="1.7" />
    </g>
  ),
  flag: <path d="M5.5 20.5v-17M5.5 4.5h13l-3 4.5 3 4.5h-13" />,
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
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[props.name]}
    </svg>
  );
}
