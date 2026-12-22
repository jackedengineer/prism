import Svg, { Circle, Path, Rect } from "react-native-svg";
import { size } from "@/theme";

/** The design's line icons (same shapes as the web's), drawn at 24. Decorative only. */
const SHAPES = {
  back: () => <Path d="M15 4.5 7.5 12l7.5 7.5" />,
  send: () => <Path d="M12 19.5v-15M5.5 11 12 4.5l6.5 6.5" />,
  compose: () => <Path d="M19.5 12.5v7h-15v-15h7M10 14l.8-3.2L18 3.5l2.5 2.5-7.3 7.2z" />,
  copy: () => <Path d="M8.5 8.5h11v11h-11zM15.5 8.5v-4h-11v11h4" />,
  check: () => <Path d="m4.5 12.5 5 5 10-11" />,
  down: () => <Path d="m6 9.5 6 6 6-6" />,
  latest: () => <Path d="M12 4v14M6 12.5l6 6 6-6" />,
  more: (c: string) => (
    <>
      <Circle cx="5" cy="12" r="1.7" fill={c} stroke="none" />
      <Circle cx="12" cy="12" r="1.7" fill={c} stroke="none" />
      <Circle cx="19" cy="12" r="1.7" fill={c} stroke="none" />
    </>
  ),
  alert: (c: string) => (
    <>
      <Path d="M12 3.5 21.5 20h-19zM12 9.5v5" />
      <Circle cx="12" cy="17.3" r="1.1" fill={c} stroke="none" />
    </>
  ),
  stop: (c: string) => (
    <Rect x="6.5" y="6.5" width="11" height="11" rx="1.5" fill={c} stroke="none" />
  ),
} as const;

export type IconName = keyof typeof SHAPES;

export function Icon(props: { name: IconName; color: string; small?: boolean }) {
  const px = props.small ? size.iconSmall : size.icon.touch;
  return (
    <Svg
      width={px}
      height={px}
      viewBox="0 0 24 24"
      fill="none"
      stroke={props.color}
      strokeWidth={1.75}
      strokeLinecap="square"
      strokeLinejoin="miter"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {SHAPES[props.name](props.color)}
    </Svg>
  );
}
