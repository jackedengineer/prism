import Svg, { Circle, Path, Rect } from "react-native-svg";
import { size } from "@/theme";

/** Tray's line icons (the same shapes as the web's), drawn on a 24 grid. Decorative only. */
const SHAPES = {
  back: () => <Path d="m15 6-6 6 6 6" />,
  send: () => <Path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" />,
  compose: () => <Path d="M13 20h7M4 20l1-4.2L16.3 4.5a2.1 2.1 0 0 1 3 3L8.2 19Z" />,
  copy: () => (
    <>
      <Rect x="9" y="9" width="11" height="11" rx="2.5" />
      <Path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15" />
    </>
  ),
  check: () => <Path d="m5 12.5 4.5 4.5L19 7.5" />,
  down: () => <Path d="m6 9 6 6 6-6" />,
  latest: () => <Path d="M12 4v14M6 12.5l6 6 6-6" />,
  close: () => <Path d="M6 6l12 12M18 6 6 18" />,
  retry: () => <Path d="M4 12a8 8 0 1 0 2.6-5.9M4 4.5V9h4.5" />,
  flag: () => <Path d="M5 21V4M5 4.5h12l-2.5 4 2.5 4H5" />,
  threads: () => <Path d="M4 7h16M4 12h16M4 17h10" />,
  arrow: () => <Path d="M17 7 7 17M7 9v8h8" />,
  settings: () => (
    <>
      <Path d="M4 7h9M19 7h1M4 17h1M11 17h9" />
      <Circle cx="16" cy="7" r="2.5" />
      <Circle cx="8" cy="17" r="2.5" />
    </>
  ),
  prism: () => <Path d="M12 4.5 20.5 19h-17Z" />,
  person: () => (
    <>
      <Circle cx="12" cy="8.5" r="3.5" />
      <Path d="M5 19.5c1.1-3.1 3.7-4.7 7-4.7s5.9 1.6 7 4.7" />
    </>
  ),
  more: (c: string) => (
    <>
      <Circle cx="5.5" cy="12" r="1.4" fill={c} stroke="none" />
      <Circle cx="12" cy="12" r="1.4" fill={c} stroke="none" />
      <Circle cx="18.5" cy="12" r="1.4" fill={c} stroke="none" />
    </>
  ),
  alert: (c: string) => (
    <>
      <Path d="M12 3.5 21.5 20h-19zM12 9.5v5" />
      <Circle cx="12" cy="17.3" r="1.1" fill={c} stroke="none" />
    </>
  ),
  stop: (c: string) => <Rect x="7" y="7" width="10" height="10" rx="2.5" fill={c} stroke="none" />,
} as const;

export type IconName = keyof typeof SHAPES;

export function Icon(props: { name: IconName; color: string; small?: boolean; size?: number }) {
  const px = props.size ?? (props.small ? size.iconSmall : size.icon.touch);
  return (
    <Svg
      width={px}
      height={px}
      viewBox="0 0 24 24"
      fill="none"
      stroke={props.color}
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {SHAPES[props.name](props.color)}
    </Svg>
  );
}
