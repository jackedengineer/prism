import {
  openEnd,
  partsText,
  type SentMessage,
  type ThreadView,
  TRAY_AT_REST,
  type TrayEvent,
  type TrayState,
  threadTitle,
  threadView,
  trayReducer,
  trayShape,
  turns,
} from "@prism/client";
import { useAnswering, useLiveQuery } from "@prism/client/react";
import { motion, tray as trayTokens } from "@prism/tokens";
import * as Clipboard from "expo-clipboard";
import { router, useFocusEffect } from "expo-router";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  AccessibilityInfo,
  BackHandler,
  type GestureResponderEvent,
  type HostInstance,
  Keyboard,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import Animated, { useAnimatedStyle, useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useServices } from "@/app-context";
import { useAllowance } from "@/components/allowance";
import type { AnswerPick } from "@/components/answer";
import { Appear } from "@/components/appear";
import { Button } from "@/components/button";
import { Icon } from "@/components/icon";
import { Press } from "@/components/press";
import { ReportSheet } from "@/components/report-sheet";
import { Text } from "@/components/text";
import { ThreadOptions } from "@/components/thread-options";
import { useGuest } from "@/guest";
import { size, space, useTheme } from "@/theme";
import { ActionsPanel } from "@/tray/actions-panel";
import { ComposePanel } from "@/tray/compose-panel";
import { clamp01 } from "@/tray/geometry";
import { Island } from "@/tray/island";
import { useKeyboardHeight } from "@/tray/keyboard";
import { ModelsPanel } from "@/tray/models-panel";
import { StatusPanel } from "@/tray/status-panel";
import { ThreadsHead, ThreadsList } from "@/tray/threads-sheet";
import { tap } from "@/utils/haptics";
import { HomePage } from "./home-page";
import { ThreadPage } from "./thread-page";

const BAR = 48;
const EDGE = trayTokens.edge;
const BEHIND = motion.sheet;
const NONE: readonly SentMessage[] = [];
/** Changes a person makes to the tray get a tap in the hand. The app's own don't. */
const BY_HAND: ReadonlySet<TrayEvent["type"]> = new Set([
  "select",
  "models",
  "retry",
  "close",
  "back",
  "picked",
  "sheet",
]);

/** A screen reader is moved into what a person opened once it has faded in. */
const LAND_MS = 400;
/**
 * A second tap this soon, this close to the first, was not aimed at what appeared under it
 * (ADR 0005, decision 9; the web uses the same). It is shorter than the 90 + 200 ms a panel's
 * contents take to arrive here too, so nothing a person has watched come to rest is refused.
 */
const STRAY_MS = 250;
const STRAY_PT = 32;

type Showing = TrayState["panel"] | "status" | "sheet";
/** Where a screen reader can be put: in what the tray shows, or at the top of the page. */
type Landing = Showing | "page";
const showing = (s: TrayState): Showing => (s.sheet ? "sheet" : trayShape(s));

/** Where a press landed, if it landed anywhere: an activation by a screen reader has no place. */
function placeOf(e: GestureResponderEvent): { pageX: number; pageY: number } | null {
  const at = e?.nativeEvent;
  return at && (at.pageX > 0 || at.pageY > 0) ? at : null;
}

/** The thread on the page: undefined while it is read, null if there is no such thread. */
function useThread(threadId: string | null): ThreadView | null | undefined {
  const read = useLiveQuery(
    async (store) => (threadId ? { threadId, view: await threadView(store, threadId) } : null),
    [threadId],
  );
  // A result for the thread that was here before is not this thread's.
  return read && read.threadId === threadId ? read.view : undefined;
}

/**
 * The one screen (ADR 0005). The page above is for reading: Home before the first message,
 * then the thread. The tray at the foot does everything else, and changes shape instead of
 * sending you anywhere, so opening a thread or starting a new one changes this screen in place.
 */
export function Chat(props: { initialThreadId?: string | null }) {
  const { app, actions } = useServices();
  const { permittedModel, options, chooseModel } = useAnswering();
  const { color } = useTheme();
  const insets = useSafeAreaInsets();
  const guest = useGuest();
  // Nobody signed in has no threads: a link to one asks them to sign in, from Home.
  const [threadId, setThreadId] = useState<string | null>(
    guest ? null : (props.initialThreadId ?? null),
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: asked once, as the screen opens.
  useEffect(() => {
    if (guest && props.initialThreadId) guest.signIn("thread");
  }, []);
  /** An example chosen by someone who isn't signed in: its words, for the message box. */
  const [fill, setFill] = useState<{ text: string } | null>(null);
  const [tray, setTray] = useState<TrayState>(TRAY_AT_REST);
  const trayNow = useRef(tray);
  /** The answer the tray's actions are for. Kept after they close, while they fade. */
  const [picked, setPicked] = useState<AnswerPick | null>(null);
  const [reporting, setReporting] = useState<AnswerPick | null>(null);
  /** When a message was last sent from this screen, so the page can bring it in. 0 for never. */
  const [sentAt, setSentAt] = useState(0);
  const [rest, setRest] = useState<number>(trayTokens.row);
  const [boxScrolls, setBoxScrolls] = useState(false);
  const [listAtTop, setListAtTop] = useState(true);
  const progress = useSharedValue(0);
  const keyboard = useKeyboardHeight();

  const view = useThread(threadId);
  const sent = useSyncExternalStore(actions.sent.subscribe, () =>
    threadId ? actions.sent.of(threadId) : NONE,
  );
  /** The thread on screen no longer exists: it was deleted on another device, or never was. */
  const gone = threadId !== null && view === null;
  const end = openEnd(view, sent);
  const { unshown, stopRunIds } = end;
  const answering = end.answering && !gone;
  // Until the thread has been read it is not known what it is doing. The tray waits: a
  // message box that turned into the pill a moment later would leave the keyboard up over
  // nothing. A message just sent from here is enough to know (it is being answered).
  const known = threadId === null || view !== undefined || unshown.length > 0;
  // What can be done with the picked answer, from the thread as it is now and not as it was
  // when the answer was picked: its saved copy, which a report quotes, can land a moment later.
  const pickedTurn =
    picked && view
      ? turns(view).find((t) => t.kind === "turn" && t.answer?.runId === picked.runId)
      : undefined;
  const canRetry = pickedTurn?.kind === "turn" && pickedTurn.isLatest;
  const pickedSaved = pickedTurn?.kind === "turn" ? pickedTurn.saved : null;
  const canReport = pickedSaved !== null;
  const head = view?.thread.head_message_id;
  const headAnswer = head ? view?.answers.get(head) : undefined;

  // Where a screen reader lands in each thing the tray can show.
  const lands = useRef<Partial<Record<Landing, HostInstance | null>>>({});
  const landAt = (key: Landing) => (el: HostInstance | null) => {
    lands.current[key] = el;
  };
  const landing = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (landing.current && clearTimeout(landing.current)), []);
  /** Takes a screen reader somewhere, once what is there has had time to appear. */
  const landOn = (to: Landing, instead?: () => void) => {
    if (landing.current) clearTimeout(landing.current);
    landing.current = setTimeout(() => {
      const el = lands.current[to];
      if (instead) instead();
      else if (el) AccessibilityInfo.sendAccessibilityEvent(el, "focus");
    }, LAND_MS);
  };
  /** What the tray shows changed under a person: go there, or back to the answer they came from. */
  const land = (was: TrayState, next: TrayState) => {
    const to = showing(next);
    if (to === showing(was)) return;
    const leftActions = was.panel === "actions" && next.panel === "compose" && !next.sheet;
    landOn(to, leftActions ? picked?.refocus : undefined);
  };

  /** One step of the tray, as the app takes it itself: nothing is felt, and nobody is moved. */
  const move = (event: TrayEvent): { was: TrayState; next: TrayState } => {
    const was = trayNow.current;
    const next = trayReducer(was, event);
    if (next !== was) {
      trayNow.current = next;
      setTray(next);
    }
    return { was, next };
  };
  /** One step of the tray. Says whether anything changed. */
  const act = (event: TrayEvent): boolean => {
    const { was, next } = move(event);
    if (next === was) return false;
    if (BY_HAND.has(event.type)) {
      tap();
      land(was, next);
    }
    return true;
  };

  // The tray just put something new under the finger. The second half of a double tap is not
  // a choice of whatever that is. A press with no place on screen (a screen reader's) never is.
  const armed = useRef<{ until: number; x: number; y: number } | null>(null);
  const arm = (e: GestureResponderEvent) => {
    const at = placeOf(e);
    armed.current = at && { until: Date.now() + STRAY_MS, x: at.pageX, y: at.pageY };
  };
  const stray = (e: GestureResponderEvent): boolean => {
    const a = armed.current;
    const at = placeOf(e);
    if (!a || !at || Date.now() > a.until) return false;
    return Math.hypot(at.pageX - a.x, at.pageY - a.y) < STRAY_PT;
  };
  const failed = (event: string) => (err: unknown) => app.log.error(event, { err });

  const moved = useEffectEvent(move);
  useEffect(() => {
    moved({ type: "answering", on: answering });
    // However the answer started, the pill has no use for the keyboard.
    if (answering) Keyboard.dismiss();
  }, [answering]);
  // What is used of the day can have changed: a thread was opened, or an answer has ended.
  const readAllowance = useAllowance()?.refresh;
  useEffect(() => {
    if (!answering) readAllowance?.();
  }, [answering, readAllowance]);
  // Nothing the tray had open applies to a thread that is gone. The threads sheet is not
  // about this thread, so it is left as it is (nothing can be open under it).
  useEffect(() => {
    if (!gone) return;
    setPicked(null);
    if (!trayNow.current.sheet) moved({ type: "left" });
  }, [gone]);

  /** Puts another thread, or Home, on the page. */
  const go = (id: string | null) => {
    Keyboard.dismiss();
    const closed = act({ type: "left" });
    if (closed || id !== threadId) tap();
    if (id === threadId) return;
    setPicked(null);
    setSentAt(0);
    setThreadId(id);
    // The page is a different one now: a screen reader starts at its top.
    landOn("page");
  };

  // Android's back button: the sheet, then the open panel, then Home, then out of the app.
  const back = useEffectEvent(() => {
    if (act({ type: "back" })) return true;
    if (threadId === null) return false;
    go(null);
    return true;
  });
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener("hardwareBackPress", () => back());
      return () => sub.remove();
    }, []),
  );

  const send = async (text: string, modelId: string) => {
    tap();
    // The tray is about to become the status pill, which has no use for the keyboard.
    Keyboard.dismiss();
    if (threadId !== null && !view) throw new Error("The thread is not on screen yet.");
    setSentAt(Date.now());
    if (threadId === null) setThreadId(await actions.startThread(text, modelId));
    else if (view) await actions.reply(view, text, modelId);
  };
  const sendExample = async (text: string) => {
    if (guest) {
      // Its words go in the box, where they stay until the person is in.
      setFill({ text });
      guest.signIn("send");
      return;
    }
    const modelId = await permittedModel();
    if (modelId) await send(text, modelId);
  };

  const pickAnswer = (pick: AnswerPick) => {
    Keyboard.dismiss();
    setPicked(pick);
    act({ type: "select", runId: pick.runId });
  };
  const pickModel = async (modelId: string, e: GestureResponderEvent) => {
    if (stray(e)) return;
    const { modelsFor } = trayNow.current;
    const target = picked;
    act({ type: "picked" });
    if (modelsFor === "retry") {
      if (!target || !threadId) return;
      const allowed = await permittedModel(modelId);
      if (!allowed) return;
      app.log.info("tray.asked_again", { runId: target.runId, modelId: allowed });
      await actions.retry(threadId, target.promptMessageId, allowed);
    } else if (modelId !== options?.modelId) {
      await chooseModel(modelId);
    }
  };
  const openSheet = (open: boolean) => {
    if (open) Keyboard.dismiss();
    act({ type: "sheet", open });
  };
  /** From a threads button: the sheet's rows arrive under the finger that pressed it. */
  const openThreads = (e: GestureResponderEvent) => {
    arm(e);
    openSheet(true);
  };

  const shape = trayShape(tray);
  const title = view ? threadTitle(view, unshown) : "";
  // What the page leaves free at its foot: the resting tray and the gap under it.
  const room = rest + EDGE + insets.bottom;

  // The page behind the sheet steps back, and the keyboard takes room from it, on the UI thread.
  const pageStyle = useAnimatedStyle(() => {
    const open = clamp01(progress.get());
    return {
      borderRadius: BEHIND.pageRadius * open,
      paddingBottom: Math.max(0, keyboard.get() - insets.bottom),
      transform: [
        { translateY: BEHIND.pageShift * open },
        { scale: 1 - (1 - BEHIND.pageScale) * open },
      ],
    };
  });
  const scrimStyle = useAnimatedStyle(() => ({ opacity: clamp01(progress.get()) }));

  return (
    <View style={styles.root}>
      <Animated.View
        accessibilityElementsHidden={tray.sheet}
        importantForAccessibility={tray.sheet ? "no-hide-descendants" : "auto"}
        style={[styles.page, { backgroundColor: color.page, paddingTop: insets.top }, pageStyle]}
      >
        <View style={styles.bar}>
          {threadId === null ? (
            <Appear key="brand" style={styles.brand}>
              <Icon name="prism" color={color.text} small />
              <Text ref={landAt("page")} variant="ui" accessibilityRole="header">
                Prism
              </Text>
              <View style={styles.grow} />
              {guest ? (
                // The opposite of the page, like everything you act with; small, at the top.
                <Press
                  onPress={() => guest.signIn("button")}
                  hitSlop={6}
                  style={[styles.signIn, { backgroundColor: color.tray }]}
                >
                  <Text variant="ui" color="onTray">
                    Sign in
                  </Text>
                </Press>
              ) : (
                <Press
                  accessibilityLabel="Account and settings"
                  onPress={() => router.push("/settings")}
                  style={styles.account}
                >
                  <View style={[styles.who, { backgroundColor: color.surface }]}>
                    <Icon name="person" color={color.text} small />
                  </View>
                </Press>
              )}
            </Appear>
          ) : (
            <Appear key={threadId} style={styles.brand}>
              <Text
                ref={landAt("page")}
                variant="meta"
                color="textMuted"
                numberOfLines={1}
                accessibilityRole="header"
                style={styles.grow}
              >
                {title}
              </Text>
              {view && <ThreadOptions view={view} title={title} onDeleted={() => go(null)} />}
            </Appear>
          )}
        </View>
        {threadId === null ? (
          <Appear key="home" style={styles.grow}>
            <HomePage
              room={room}
              note={guest?.note ?? null}
              onExample={(text) => void sendExample(text).catch(failed("home.example_failed"))}
            />
          </Appear>
        ) : view === null ? (
          <View key="missing" style={[styles.grow, styles.missing, { paddingBottom: room }]}>
            <Text>This thread doesn't exist, or it was deleted.</Text>
            <Button label="Go to Home" onPress={() => go(null)} />
          </View>
        ) : (
          // Before the thread has been read it already shows what was just sent from here.
          <Appear key={threadId} style={styles.grow}>
            <ThreadPage
              threadId={threadId}
              view={view}
              unshown={unshown}
              answering={answering}
              selected={tray.selected}
              sentAt={sentAt}
              room={room}
              onPick={pickAnswer}
              onThreadGone={() => go(null)}
            />
          </Appear>
        )}
      </Animated.View>
      <Animated.View
        pointerEvents={tray.sheet ? "auto" : "none"}
        style={[StyleSheet.absoluteFill, { backgroundColor: color.scrim }, scrimStyle]}
      >
        {/* A tap beside the sheet closes it. A screen reader uses the sheet's own handle. */}
        <Pressable
          accessible={false}
          importantForAccessibility="no"
          onPress={() => openSheet(false)}
          style={StyleSheet.absoluteFill}
        />
      </Animated.View>
      <Island
        shape={shape}
        sheetOpen={tray.sheet}
        progress={progress}
        keyboard={keyboard}
        listAtTop={listAtTop}
        canDragOpen={!boxScrolls}
        onSheet={openSheet}
        onRest={setRest}
        onEscape={() => act({ type: "back" })}
        panels={{
          compose: (
            <ComposePanel
              threadId={threadId}
              reply={gone ? "gone" : known ? "ready" : "wait"}
              landRef={landAt("compose")}
              onSend={send}
              onThreads={openThreads}
              onModels={(e) => {
                if (guest) return guest.signIn("model");
                arm(e);
                Keyboard.dismiss();
                act({ type: "models" });
              }}
              onScrolls={setBoxScrolls}
              fill={fill}
            />
          ),
          status: (
            <StatusPanel
              active={shape === "status"}
              answer={headAnswer}
              nextModelId={options?.modelId}
              landRef={landAt("status")}
              onStop={
                stopRunIds.length > 0
                  ? () => {
                      tap();
                      // Every answer still being written: a question asked of several
                      // models on the web stops as one.
                      void actions.stop(...stopRunIds).catch(failed("run.stop_failed"));
                    }
                  : null
              }
              onThreads={openThreads}
            />
          ),
          actions: (
            <ActionsPanel
              landRef={landAt("actions")}
              canRetry={canRetry}
              canReport={canReport}
              onCopy={async () => {
                if (!picked) return false;
                // The clipboard can refuse (the system's own limits). Which answer, never its words.
                const copied = await Clipboard.setStringAsync(picked.text).catch((err: unknown) => {
                  app.log.warn("answer.copy_failed", { runId: picked.runId, err });
                  return null;
                });
                if (copied === false) app.log.warn("answer.copy_failed", { runId: picked.runId });
                if (copied) tap();
                return copied === true;
              }}
              onCopied={() => {
                const s = trayNow.current;
                // Still this answer's actions: close them. Anything else is left as it is.
                if (s.panel === "actions" && s.selected === picked?.runId) {
                  // No tap in the hand: the copy gave one. But what a screen reader was on is gone.
                  const { was, next } = move({ type: "close" });
                  land(was, next);
                }
              }}
              onRetry={(e) => {
                arm(e);
                act({ type: "retry" });
              }}
              onReport={() => {
                // A report quotes the saved answer, which is what the server has.
                if (picked && pickedSaved) {
                  setReporting({ ...picked, text: partsText(pickedSaved) });
                }
                act({ type: "close" });
              }}
              onClose={() => act({ type: "close" })}
            />
          ),
          models: (
            <ModelsPanel
              landRef={landAt("models")}
              title={tray.modelsFor === "retry" ? "Ask again with" : "Answer with"}
              chosenId={
                tray.modelsFor === "retry" ? (picked?.modelId ?? null) : (options?.modelId ?? null)
              }
              closeWith={tray.modelsFor === "retry" ? "button" : "chip"}
              onPick={(id, e) => void pickModel(id, e).catch(failed("models.save_failed"))}
              onClose={(e) => {
                // The chip is under the thumb that opened the list: the second half of a
                // double tap doesn't close it again.
                if (e && stray(e)) return;
                act({ type: "close" });
              }}
            />
          ),
        }}
        sheetHead={
          <ThreadsHead
            landRef={landAt("sheet")}
            onNew={(e) => {
              if (!stray(e)) go(null);
            }}
            onClose={() => openSheet(false)}
          />
        }
        sheetBody={
          <ThreadsList
            current={threadId}
            open={tray.sheet}
            onOpen={(id, e) => {
              if (!stray(e)) go(id);
            }}
            onAtTop={setListAtTop}
            onSettings={() => {
              openSheet(false);
              router.push("/settings");
            }}
          />
        }
      />
      {reporting && (
        <ReportSheet
          runId={reporting.runId}
          question={reporting.question}
          answer={reporting.text}
          onClose={() => setReporting(null)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // What shows around the page when it steps back behind the threads sheet.
  root: { flex: 1, backgroundColor: "#000" },
  page: { flex: 1, overflow: "hidden", transformOrigin: "top" },
  grow: { flex: 1 },
  bar: {
    height: BAR,
    justifyContent: "center",
    paddingLeft: space.page,
    paddingRight: space.tight,
  },
  brand: { flexDirection: "row", alignItems: "center", gap: space.small },
  signIn: {
    minHeight: 36,
    justifyContent: "center",
    paddingHorizontal: space.base,
    marginRight: space.page - space.tight,
    borderRadius: 18,
  },
  account: {
    width: size.tap.android,
    height: size.tap.android,
    marginRight: space.small,
    alignItems: "center",
    justifyContent: "center",
  },
  who: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  missing: { alignItems: "center", justifyContent: "center", gap: space.base, padding: space.page },
});
