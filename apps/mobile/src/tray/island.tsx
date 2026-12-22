import type { TrayShape } from "@prism/client";
import { motion, tray as trayTokens } from "@prism/tokens";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Keyboard, type LayoutChangeEvent, StyleSheet, View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  type SharedValue,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaFrame, useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { useTheme } from "@/theme";
import {
  clamp01,
  type Frame,
  islandFrame,
  type Measured,
  openTop,
  PILL_MIN_WIDTH,
  restBase,
  rubber,
  shapeTarget,
  travel,
} from "./geometry";
import { ALWAYS, EASE_OUT, fadeIn, fadeOut, MS, PANEL_DELAY_MS, RISE, SPRING } from "./motion";
import { sheetRelease } from "./sheet-release";

const EDGE = trayTokens.edge;
const START = motion.gesture.startDistance;
const FLICK = motion.gesture.flickVelocity;
const SETTLE = motion.gesture.settleFraction;
/** How far the open sheet stretches when pulled up, and the resting tray sinks when pulled down. */
const STRETCH = 44;
const SINK = 16;
/** The sheet's springs are never thrown harder than this, in sheet-lengths per second. */
const MAX_THROW = 14;
/** The tray's own controls are gone by this much of the way open; the sheet's arrive after. */
const BASE_GONE = 0.12;
const SHEET_IN = 0.3;
/** A size change this soon after a change of shape is part of it, and moves like it. */
const SHAPE_SETTLE_MS = 500;

const SHAPES: readonly TrayShape[] = ["compose", "status", "actions", "models"];

export interface IslandProps {
  /** What the tray shows while the threads sheet is closed. */
  shape: TrayShape;
  sheetOpen: boolean;
  /**
   * How open the threads sheet is: 0 closed, 1 open, past either end while a finger pulls it
   * there. The screen draws the page behind from the same number.
   */
  progress: SharedValue<number>;
  /** The keyboard's height above the foot of the screen: the tray rides it. */
  keyboard: SharedValue<number>;
  /** One per shape. All stay mounted and measured; only the current one shows and can be touched. */
  panels: Record<TrayShape, ReactNode>;
  /** The sheet's heading, which always drags the sheet. */
  sheetHead: ReactNode;
  /** The sheet's list, which drags the sheet down only from its own top. */
  sheetBody: ReactNode;
  listAtTop: boolean;
  /** Off while the message box scrolls its own text, so that scroll isn't taken for a drag. */
  canDragOpen: boolean;
  /** A finger let go and the sheet is on its way open or closed. */
  onSheet: (open: boolean) => void;
  /** The height the composer rests at, so the page can end above it. */
  onRest?: (height: number) => void;
  /** A screen reader's "go back" gesture, made inside the tray. */
  onEscape: () => void;
}

/** The most room a panel can have: the page keeps its peek above it. */
export function useTrayRoom(): number {
  const frame = useSafeAreaFrame();
  const insets = useSafeAreaInsets();
  const f: Frame = {
    width: frame.width,
    height: frame.height,
    top: insets.top,
    bottom: insets.bottom,
  };
  return Math.max(trayTokens.row, f.height - openTop(f) - restBase(f));
}

/**
 * The tray itself (ADR 0005): one dark shape at the foot of the screen that is resized, never
 * replaced. Its frame and corners are numbers on the UI thread: four springs for the shape and
 * one number for the threads sheet, which a finger or a spring moves. Nothing here waits for an
 * animation to finish, so every change can be interrupted by the next one.
 */
export function Island(props: IslandProps) {
  const { shape, sheetOpen, progress, keyboard, onSheet, onRest } = props;
  const { color } = useTheme();
  const frame = useSafeAreaFrame();
  const insets = useSafeAreaInsets();
  const still = useReducedMotion();
  const { width, height } = frame;
  const top = insets.top;
  const foot = insets.bottom;

  const [measured, setMeasured] = useState<Measured>({
    compose: trayTokens.row,
    status: { width: PILL_MIN_WIDTH, height: trayTokens.pill },
    actions: trayTokens.row,
    models: trayTokens.row,
  });
  const target = shapeTarget(shape, measured, { width, height, top, bottom: foot });

  // The shape: four springs that are given a new target and keep their speed.
  const h = useSharedValue(target.height);
  const gap = useSharedValue(target.gap);
  const side = useSharedValue(target.side);
  const corner = useSharedValue(target.radius);
  /** With Reduce Motion on a shape can't travel, so the tray dissolves into its new one. */
  const dissolve = useSharedValue(1);
  const last = useRef({ shape, at: 0, laidOut: false });

  useLayoutEffect(() => {
    const was = last.current;
    const changed = was.shape !== shape;
    const now = Date.now();
    if (changed) last.current = { ...was, shape, at: now };
    if (!was.laidOut) {
      // Before the first layout there is nothing on screen to move from.
      h.set(target.height);
      gap.set(target.gap);
      side.set(target.side);
      corner.set(target.radius);
      return;
    }
    const spring = changed || now - was.at < SHAPE_SETTLE_MS ? SPRING.tray : SPRING.resize;
    h.set(withSpring(target.height, spring));
    gap.set(withSpring(target.gap, spring));
    side.set(withSpring(target.side, spring));
    corner.set(withSpring(target.radius, spring));
    if (changed && still) {
      dissolve.set(0.2);
      dissolve.set(withTiming(1, { duration: MS.panel, easing: EASE_OUT, ...ALWAYS }));
    }
  }, [
    shape,
    target.height,
    target.gap,
    target.side,
    target.radius,
    still,
    h,
    gap,
    side,
    corner,
    dissolve,
  ]);

  // The sheet: where it is heading, and what a finger is doing to it.
  const heading = useSharedValue(sheetOpen ? 1 : 0);
  const grabbedAt = useSharedValue(0);
  const fingerAt = useSharedValue(0);
  const reach = useSharedValue(1);
  const dragging = useSharedValue(false);
  /** A drag has just set the sheet off, so the lift that follows has nothing to resume. */
  const thrown = useSharedValue(false);
  /** A drag already sent the sheet this way on the UI thread: don't start it again from here. */
  const sentByDrag = useRef<boolean | null>(null);
  const firstSheet = useRef(true);

  useEffect(() => {
    if (firstSheet.current) {
      firstSheet.current = false;
      return;
    }
    const byDrag = sentByDrag.current === sheetOpen;
    sentByDrag.current = null;
    if (byDrag) return;
    heading.set(sheetOpen ? 1 : 0);
    progress.set(withSpring(sheetOpen ? 1 : 0, sheetOpen ? SPRING.sheetOpen : SPRING.sheetClose));
    if (still) {
      dissolve.set(0.2);
      dissolve.set(withTiming(1, { duration: MS.panel, easing: EASE_OUT, ...ALWAYS }));
    }
  }, [sheetOpen, still, heading, progress, dissolve]);

  const released = (open: boolean) => {
    sentByDrag.current = open === sheetOpen ? null : open;
    onSheet(open);
  };
  const hideKeyboard = () => Keyboard.dismiss();

  /** A finger landed: a sheet that was moving waits under it. */
  const hold = () => {
    "worklet";
    cancelAnimation(progress);
  };
  const grab = (e: { translationY: number }) => {
    "worklet";
    dragging.set(true);
    grabbedAt.set(progress.get());
    fingerAt.set(e.translationY);
    reach.set(
      travel(
        { height: h.get(), gap: gap.get(), side: side.get(), radius: corner.get() },
        { width, height, top, bottom: foot },
      ),
    );
    scheduleOnRN(hideKeyboard);
  };
  const follow = (e: { translationY: number }) => {
    "worklet";
    // One to one with the finger. Past either end the drawing resists; the number doesn't.
    progress.set(grabbedAt.get() - (e.translationY - fingerAt.get()) / reach.get());
  };
  const letGo = (e: { velocityY: number; canceled: boolean }) => {
    "worklet";
    if (!dragging.get()) return;
    dragging.set(false);
    thrown.set(true);
    if (e.canceled) {
      // The drag was taken from the finger: Back closed the sheet under it, or the system
      // stepped in. Nothing was decided, so the sheet carries on to where it was heading
      // and the screen is told nothing. (Telling it "open" here undid the Back.)
      const to = heading.get();
      progress.set(withSpring(to, to === 1 ? SPRING.sheetOpen : SPRING.sheetClose));
      return;
    }
    const wasOpen = grabbedAt.get() > 0.5;
    const velocity = e.velocityY / 1000;
    const open = sheetRelease({
      wasOpen,
      progress: progress.get(),
      velocity,
      flick: FLICK,
      settle: SETTLE,
    });
    const speed = Math.max(-MAX_THROW, Math.min(MAX_THROW, (-velocity * 1000) / reach.get()));
    heading.set(open ? 1 : 0);
    progress.set(
      withSpring(open ? 1 : 0, {
        ...(open ? SPRING.sheetOpen : SPRING.sheetClose),
        velocity: speed,
      }),
    );
    scheduleOnRN(released, open);
  };
  /** The finger left without dragging: a sheet that was held carries on to where it was going. */
  const release = () => {
    "worklet";
    const wasThrown = thrown.get();
    thrown.set(false);
    if (wasThrown || dragging.get() || progress.get() === heading.get()) return;
    const open = heading.get() === 1;
    progress.set(withSpring(heading.get(), open ? SPRING.sheetOpen : SPRING.sheetClose));
  };

  // The worklets plugin reads these objects as written, so each is spelled out in full.
  const resting = !sheetOpen && props.canDragOpen && (shape === "compose" || shape === "status");
  const panTray = usePanGesture({
    testID: "tray",
    activeOffsetY: [-START, START],
    failOffsetX: [-2 * START, 2 * START],
    onBegin: hold,
    onActivate: grab,
    onUpdate: follow,
    onDeactivate: letGo,
    onFinalize: release,
    enabled: resting,
  });
  const panHead = usePanGesture({
    testID: "threads-head",
    activeOffsetY: [-START, START],
    failOffsetX: [-2 * START, 2 * START],
    onBegin: hold,
    onActivate: grab,
    onUpdate: follow,
    onDeactivate: letGo,
    onFinalize: release,
    enabled: sheetOpen,
  });
  // Downward only, and only from the top of the list: any other touch is the list's own scroll.
  const panList = usePanGesture({
    testID: "threads-list",
    activeOffsetY: START,
    failOffsetY: -START,
    failOffsetX: [-2 * START, 2 * START],
    onBegin: hold,
    onActivate: grab,
    onUpdate: follow,
    onDeactivate: letGo,
    onFinalize: release,
    enabled: sheetOpen && props.listAtTop,
  });

  const islandStyle = useAnimatedStyle(() => {
    const f = { width, height, top, bottom: Math.max(foot, keyboard.get()) };
    const s = { height: h.get(), gap: gap.get(), side: side.get(), radius: corner.get() };
    const g = progress.get();
    const span = travel(s, f);
    const r = islandFrame(s, clamp01(g), g > 1 ? rubber((g - 1) * span, STRETCH) : 0, f);
    return {
      left: r.left,
      right: r.left,
      bottom: r.bottom,
      height: r.height,
      borderTopLeftRadius: r.radiusTop,
      borderTopRightRadius: r.radiusTop,
      borderBottomLeftRadius: r.radiusBottom,
      borderBottomRightRadius: r.radiusBottom,
      opacity: dissolve.get(),
      transform: [{ translateY: g < 0 ? rubber(-g * span, SINK) : 0 }],
    };
  });
  // The tray's own controls keep their place on screen while its sides move in or out.
  const baseStyle = useAnimatedStyle(() => {
    const open = clamp01(progress.get());
    return { left: EDGE - side.get() * (1 - open), opacity: clamp01(1 - open / BASE_GONE) };
  });
  const sheetStyle = useAnimatedStyle(() => {
    const open = clamp01(progress.get());
    return { left: -side.get() * (1 - open), opacity: clamp01((open - BASE_GONE) / SHEET_IN) };
  });

  const measure = (name: TrayShape) => (e: LayoutChangeEvent) => {
    const { width: w, height: ht } = e.nativeEvent.layout;
    last.current.laidOut = true;
    if (name === "compose" && !sheetOpen) onRest?.(ht);
    setMeasured((m) => {
      if (name === "status") {
        const same = Math.abs(m.status.width - w) < 0.5 && Math.abs(m.status.height - ht) < 0.5;
        return same ? m : { ...m, status: { width: w, height: ht } };
      }
      return Math.abs(m[name] - ht) < 0.5 ? m : { ...m, [name]: ht };
    });
  };

  return (
    <GestureDetector gesture={panTray}>
      <Animated.View style={[styles.island, { backgroundColor: color.tray }, islandStyle]}>
        <Animated.View
          pointerEvents={sheetOpen ? "none" : "box-none"}
          accessibilityElementsHidden={sheetOpen}
          importantForAccessibility={sheetOpen ? "no-hide-descendants" : "auto"}
          onAccessibilityEscape={props.onEscape}
          style={[styles.base, { width: width - 2 * EDGE }, baseStyle]}
        >
          {SHAPES.map((name) => (
            <Panel key={name} shown={name === shape} centred={name === "status"} still={still}>
              <View onLayout={measure(name)} style={name === "status" && styles.pill}>
                {props.panels[name]}
              </View>
            </Panel>
          ))}
        </Animated.View>
        <Animated.View
          pointerEvents={sheetOpen ? "auto" : "none"}
          accessibilityElementsHidden={!sheetOpen}
          importantForAccessibility={sheetOpen ? "auto" : "no-hide-descendants"}
          accessibilityViewIsModal={sheetOpen}
          onAccessibilityEscape={props.onEscape}
          style={[styles.sheet, { width, height: height - (top + trayTokens.peek) }, sheetStyle]}
        >
          <GestureDetector gesture={panHead}>
            <View collapsable={false}>{props.sheetHead}</View>
          </GestureDetector>
          <GestureDetector gesture={panList}>
            <View collapsable={false} style={styles.grow}>
              {props.sheetBody}
            </View>
          </GestureDetector>
        </Animated.View>
      </Animated.View>
    </GestureDetector>
  );
}

/**
 * One shape's content, anchored to the foot of the tray. Leaving, it fades in 120 ms; arriving,
 * it waits for that and fades in over 200 ms as it rises 6 points. The rise is read from the
 * fade, so turning back halfway can't make it jump. With Reduce Motion on only the fade is left.
 */
function Panel(props: { shown: boolean; centred: boolean; still: boolean; children: ReactNode }) {
  const { shown, still } = props;
  const opacity = useSharedValue(shown ? 1 : 0);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    opacity.set(shown ? withDelay(PANEL_DELAY_MS, withTiming(1, fadeIn)) : withTiming(0, fadeOut));
  }, [shown, opacity]);
  const style = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ translateY: still ? 0 : (1 - opacity.get()) * RISE }],
  }));
  return (
    <Animated.View
      pointerEvents={shown ? "box-none" : "none"}
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? "auto" : "no-hide-descendants"}
      style={[styles.panel, props.centred && styles.centred, style]}
    >
      {props.children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  island: { position: "absolute", overflow: "hidden" },
  base: { position: "absolute", top: 0, bottom: 0 },
  panel: { position: "absolute", left: 0, right: 0, bottom: 0 },
  centred: { alignItems: "center" },
  pill: { minWidth: PILL_MIN_WIDTH },
  sheet: { position: "absolute", top: 0 },
  grow: { flex: 1 },
});
