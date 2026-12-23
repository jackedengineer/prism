import { carry } from "@prism/client";
import { useAnswering, useDraft } from "@prism/client/react";
import { modelInfo } from "@prism/models";
import { tray as trayTokens } from "@prism/tokens";
import { type Ref, useCallback, useEffect, useRef, useState } from "react";
import {
  type GestureResponderEvent,
  type HostInstance,
  Pressable,
  StyleSheet,
  TextInput,
  type TextInputInstance,
  View,
} from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useServices } from "@/app-context";
import { Icon } from "@/components/icon";
import { Press } from "@/components/press";
import { useGuest } from "@/guest";
import { size, useTheme } from "@/theme";
import { ModelChip } from "./model-chip";
import { ALWAYS, EASE_GROW, EASE_OUT, MS } from "./motion";

const ROW = trayTokens.row;
/** The box's inset from the tray's sides, and from its top, once it has a row to itself. */
const INSET = 18;
const TOP = 14;
const GAP = 2;
/** Where the box starts at rest: after the threads button. */
const REST_LEFT = 50;
const LINES = 5;

export interface ComposePanelProps {
  /** null for a new thread. */
  threadId: string | null;
  /**
   * What can be written here. "wait": the thread is still being read, so the box is drawn
   * but can't be typed in yet. "gone": the thread no longer exists, so there is no message
   * box, nothing can be sent and nothing is saved for it; the threads button is the way out.
   */
  reply: "ready" | "wait" | "gone";
  /** Called with a model the person has allowed. */
  onSend: (text: string, modelId: string) => Promise<void>;
  onThreads: (e: GestureResponderEvent) => void;
  onModels: (e: GestureResponderEvent) => void;
  /** Where a screen reader lands when the tray comes back to this shape. */
  landRef?: Ref<HostInstance> | undefined;
  /** The box is scrolling its own text, so a drag on it is not for the tray. */
  onScrolls: (scrolls: boolean) => void;
  /** Words to put in the box: an example someone who isn't signed in chose. */
  fill?: { text: string } | null;
}

/**
 * The tray at rest (brief A3): threads, the message box, the model, send. With nothing typed it
 * is one row. Focused or holding text, the box takes a row of its own above the buttons and
 * grows to five lines, then scrolls. Drafts are kept on this device a second after typing
 * stops, and a failed send gives the text back.
 *
 * Nobody signed in: the box is typed in all the same. Sending asks to sign in and leaves the
 * words where they are; they are carried into the account's app and sent there (ADR 0007,
 * decision 2). Nothing is saved meanwhile, because there is nowhere to save it.
 *
 * The box takes touches only while it is being typed in. On Android a text field that is
 * touched tells its parents to leave the touch alone, and Gesture Handler then cancels the
 * tray's drag: a drag up that began on the box would never open the threads. So at rest a
 * plain pressable lies where the box is and starts the typing. A screen reader never meets
 * it: it finds the one field and activates that.
 */
export function ComposePanel(props: ComposePanelProps) {
  const { app, actions } = useServices();
  const { permittedModel, options } = useAnswering();
  const { color, text: type } = useTheme();
  const { threadId } = props;
  const guest = useGuest();
  const [sending, setSending] = useState(false);
  const [focused, setFocused] = useState(false);
  // The shared hook keeps each thread's text, saves it a second after typing stops and when
  // the thread under the box changes. It does not save when the box itself is taken off
  // screen, so what it has not saved yet is tracked here and saved then, and only then: a
  // second save of old text could wipe a draft that arrived in between.
  const waiting = useRef<{ threadId: string | null; text: string } | null>(null);
  // Threads seen to be gone. Text typed a moment before one went is still waiting to be
  // saved, here or in the hook, and must not be saved for a thread that isn't there.
  const dead = useRef(new Set<string>());
  const gone = props.reply === "gone";
  const ready = props.reply === "ready";
  useEffect(() => {
    if (!gone || threadId === null) return;
    dead.current.add(threadId);
    setFocused(false);
  }, [gone, threadId]);
  const save = useCallback(
    (id: string | null, text: string) => {
      if (waiting.current?.threadId === id) waiting.current = null;
      if (guest || (id !== null && dead.current.has(id))) return Promise.resolve();
      return actions.saveDraft(id, text);
    },
    [actions, guest],
  );
  const draft = useDraft(threadId, app.account.deviceId, save);
  useEffect(
    () => () => {
      const left = waiting.current;
      if (!left) return;
      save(left.threadId, left.text).catch((err: unknown) =>
        app.log.error("composer.draft_save_failed", { err }),
      );
    },
    [save, app],
  );
  /** The thread under the box now, for work that started under another. */
  const under = useRef(threadId);
  useEffect(() => {
    under.current = threadId;
  }, [threadId]);
  const input = useRef<TextInputInstance>(null);
  const startTyping = () => input.current?.focus();
  const body = type("body");
  const line = body.lineHeight;
  const [content, setContent] = useState(line);
  /** The buttons' row, which is taller than the token at the largest text sizes. */
  const [row, setRow] = useState<number>(ROW);
  const boxHeight = Math.max(line, Math.min(content, line * LINES));
  const scrolls = content > line * LINES + 1;
  const open = !gone && (focused || draft.text.length > 0);
  const canSend = ready && draft.text.trim().length > 0 && !sending;

  const { onScrolls } = props;
  useEffect(() => onScrolls(scrolls), [scrolls, onScrolls]);

  // The box changes rows: carry it there (a transform, not a layout) instead of letting it jump.
  const rest = useSharedValue(open ? 0 : 1);
  useEffect(() => {
    rest.set(withTiming(open ? 0 : 1, { duration: MS.panel, easing: EASE_GROW }));
  }, [open, rest]);
  const restLift = row + GAP - (row - line) / 2;
  const boxStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: (REST_LEFT - INSET) * rest.get() },
      { translateY: restLift * rest.get() },
    ],
  }));

  // Send fills with yellow when there is something to send.
  const lit = useSharedValue(canSend ? 1 : 0);
  useEffect(() => {
    lit.set(withTiming(canSend ? 1 : 0, { duration: MS.press, easing: EASE_OUT, ...ALWAYS }));
  }, [canSend, lit]);
  const fillStyle = useAnimatedStyle(() => ({
    opacity: lit.get(),
    transform: [{ scale: 0.9 + 0.1 * lit.get() }],
  }));

  const typed = (text: string) => {
    waiting.current = { threadId, text };
    draft.setText(text);
  };
  // What is in the box goes with someone who signs in.
  useEffect(() => {
    if (guest) carry.keep(draft.text);
  }, [guest, draft.text]);
  const { fill } = props;
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when new words are handed over.
  useEffect(() => {
    if (fill) typed(fill.text);
  }, [fill]);

  const send = async () => {
    if (!canSend) return;
    if (guest) {
      // The text stays in the box, and is sent once they are in.
      guest.signIn("send");
      return;
    }
    const value = draft.text;
    setSending(true);
    try {
      const modelId = await permittedModel();
      if (!modelId) return; // said no: nothing was sent, and the text stays in the box
      draft.clear();
      waiting.current = null;
      setContent(line);
      await props.onSend(value, modelId);
    } catch (err) {
      // Nothing is lost: back in the box, or in that thread's draft if it has left the page.
      if (under.current === threadId) typed(value);
      else {
        save(threadId, value).catch((e: unknown) =>
          app.log.error("composer.draft_save_failed", { err: e }),
        );
      }
      app.log.error("composer.send_failed", { err });
    } finally {
      setSending(false);
    }
  };

  // What was typed before signing in arrives with the person, on Home, where it was typed;
  // sent at once if sending is what asked for the sign-in.
  const [arrived, setArrived] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the box is first drawn.
  useEffect(() => {
    if (guest || threadId !== null) return;
    const carried = carry.take();
    if (!carried) return;
    typed(carried.text);
    setArrived(carried.send);
  }, []);
  const sendArrived = useRef(send);
  sendArrived.current = send;
  useEffect(() => {
    if (!arrived || !canSend) return;
    setArrived(false);
    void sendArrived.current();
  }, [arrived, canSend]);

  const models = options?.models ?? [];
  const chosen = options ? modelInfo(options.modelId) : undefined;
  const none = options?.models?.length === 0;
  const label = threadId ? "Reply" : "Ask anything";
  return (
    <View style={{ paddingTop: open ? TOP + boxHeight + GAP : 0 }}>
      {!gone && (
        <Animated.View
          pointerEvents={ready && focused ? "auto" : "none"}
          style={[styles.box, { bottom: row + GAP }, boxStyle]}
        >
          <TextInput
            ref={input}
            accessibilityLabel={label}
            placeholder={label}
            placeholderTextColor={color.traySoft}
            selectionColor={color.accent}
            cursorColor={color.accent}
            value={draft.text}
            editable={ready}
            onChangeText={typed}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            onContentSizeChange={(e) => setContent(e.nativeEvent.contentSize.height)}
            multiline
            scrollEnabled={scrolls}
            allowFontScaling={false}
            textAlignVertical="top"
            style={[
              styles.input,
              { color: color.onTray, height: boxHeight },
              { fontFamily: body.fontFamily, fontSize: body.fontSize, lineHeight: line },
            ]}
          />
        </Animated.View>
      )}
      {ready && open && !focused && (
        // Over a draft that is not being typed in.
        <Pressable
          testID="message-box-draft"
          accessible={false}
          importantForAccessibility="no"
          onPress={startTyping}
          style={[styles.box, { bottom: row + GAP, height: boxHeight }]}
        />
      )}
      <View
        pointerEvents="box-none"
        onLayout={(e) => setRow(e.nativeEvent.layout.height)}
        style={styles.row}
      >
        <Press
          ref={props.landRef}
          accessibilityLabel="Threads"
          onPress={props.onThreads}
          hitSlop={4}
          style={styles.round}
        >
          <Icon name="threads" color={color.onTray} />
        </Press>
        {!ready ? (
          <View pointerEvents="none" style={styles.rest} />
        ) : (
          // Where the empty box rests, and the free part of the row once it has moved up.
          <Pressable
            testID="message-box-rest"
            accessible={false}
            importantForAccessibility="no"
            onPress={startTyping}
            style={styles.rest}
          />
        )}
        <ModelChip
          label={none ? "No model available" : (chosen?.label ?? "")}
          short={none ? "No model" : (chosen?.short ?? "")}
          open={false}
          // Someone who isn't signed in has no list yet: the chip asks them to sign in.
          canOpen={models.length > 0 || guest !== null}
          disabled={gone || (models.length === 0 && !guest)}
          onPress={props.onModels}
        />
        <Press
          accessibilityLabel="Send"
          disabled={!canSend}
          onPress={() => void send()}
          hitSlop={8}
          style={styles.round}
        >
          <Animated.View style={[styles.fill, { backgroundColor: color.accent }, fillStyle]} />
          <Icon name="send" color={canSend ? color.onAccent : color.traySoft} />
        </Press>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { position: "absolute", left: INSET, right: INSET },
  input: { padding: 0, margin: 0, includeFontPadding: false },
  row: { minHeight: ROW, flexDirection: "row", alignItems: "center", paddingHorizontal: 6 },
  rest: { flex: 1, alignSelf: "stretch" },
  round: {
    width: size.tap.ios,
    height: size.tap.ios,
    alignItems: "center",
    justifyContent: "center",
  },
  fill: { position: "absolute", width: 40, height: 40, borderRadius: 20 },
});
