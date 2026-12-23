import {
  partsText,
  type SentMessage,
  type ThreadMessage,
  type ThreadView,
  turns,
} from "@prism/client";
import { useAnswering } from "@prism/client/react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Platform,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
} from "react-native";
import Animated, { useReducedMotion } from "react-native-reanimated";
import { useServices } from "@/app-context";
import { AiNote } from "@/components/ai-note";
import { Answer, type AnswerPick } from "@/components/answer";
import { Appear } from "@/components/appear";
import { Icon } from "@/components/icon";
import { Markdown } from "@/components/markdown";
import { Press } from "@/components/press";
import { StaleWaiting } from "@/components/stale-waiting";
import { Text } from "@/components/text";
import { radius, size, space, useTheme } from "@/theme";
import { MS } from "@/tray/motion";
import { landing } from "@/utils/landing";

/** The page starts this far under the bar. */
const TOP_GAP = 12;
/** Other turns step back this far while one answer's actions are open. */
const DIMMED = 0.4;
/** A new message rises this far into place. */
const SEND_RISE = 40;
/** A message drawn this soon after a send from this screen is the one that was sent. */
const FRESH_MS = 3000;

export interface ThreadPageProps {
  threadId: string;
  /** undefined until the thread has been read: what was sent from here shows meanwhile. */
  view: ThreadView | undefined;
  /** Sent from here, not yet read back from the database. */
  unshown: readonly SentMessage[];
  answering: boolean;
  /** The answer whose actions are open in the tray, by run id. */
  selected: string | null;
  /** When a message was last sent from this screen; 0 for never. It rises in and comes to the top. */
  sentAt: number;
  /** Room to leave at the foot for the tray. */
  room: number;
  onPick: (pick: AnswerPick) => void;
  /** The thread was never sent and its only message was taken back. */
  onThreadGone: () => void;
}

/**
 * A thread (brief A2), for reading. The page never scrolls by itself while an answer arrives;
 * the one scroll Prism makes is to bring a message you just sent up the page: to the top for
 * the first, and after that to where the end of the last answer is still in view above it
 * (ADR 0007, decision 3).
 */
export function ThreadPage(props: ThreadPageProps) {
  const { threadId, view, unshown, answering, selected, sentAt, room } = props;
  const { actions } = useServices();
  const { permittedModel } = useAnswering();
  const { color } = useTheme();
  const scroller = useRef<ScrollViewInstance>(null);
  const still = useReducedMotion();
  const [atEnd, setAtEnd] = useState(true);
  const [viewport, setViewport] = useState(0);
  const shownIds = useMemo(() => (view ? new Set(view.path.map((m) => m.id)) : null), [view]);
  const headStatus = view?.thread.head_message_id
    ? view.answers.get(view.thread.head_message_id)?.status
    : undefined;

  useEffect(() => {
    if (shownIds) actions.sent.settle(threadId, shownIds);
  }, [shownIds, actions, threadId]);

  // Seen it: clear the unread mark here and on the user's other devices (§8).
  useEffect(() => {
    if (answering || !view) return;
    if (view.thread.last_activity_at > view.thread.last_read_at) void actions.markRead(threadId);
  }, [view, answering, actions, threadId]);

  // "Answering" once and "Answer ready" once; never word by word.
  const wasAnswering = useRef(false);
  useEffect(() => {
    if (answering && !wasAnswering.current) AccessibilityInfo.announceForAccessibility("Answering");
    if (!answering && wasAnswering.current && headStatus === "done") {
      AccessibilityInfo.announceForAccessibility("Answer ready");
    }
    wasAnswering.current = answering;
  }, [answering, headStatus]);

  // The message just sent says so itself, as it is first drawn. It is then kept tall and
  // brought to the top.
  const [freshId, setFreshId] = useState<string | null>(null);

  const rows = rowsOf(view, unshown);
  const lastId = rows.at(-1)?.id;
  /** How far under the bar the message just sent rests. */
  const land = landing(viewport, rows[0]?.id === freshId);

  // The one scroll: that message comes up the page, once, when it has a place.
  const tops = useRef(new Map<string, number>());
  const broughtUp = useRef<string | null>(null);
  const bringUp = () => {
    if (!freshId || broughtUp.current === freshId) return;
    const top = tops.current.get(freshId);
    if (top === undefined) return;
    broughtUp.current = freshId;
    scroller.current?.scrollTo({ y: Math.max(0, top - land), animated: !still });
  };
  useEffect(bringUp);
  const place = (id: string) => (y: number) => {
    tops.current.set(id, y);
    if (id === freshId) bringUp();
  };
  // Tall enough that the new message can rest there with its answer growing under it.
  const tall = (id: string) =>
    id === freshId && id === lastId && viewport > 0
      ? { minHeight: viewport - room - land }
      : undefined;

  return (
    <View style={styles.grow}>
      <ScrollView
        ref={scroller}
        keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.column, { paddingBottom: room + space.base }]}
        onLayout={(e) => setViewport(e.nativeEvent.layout.height)}
        onScroll={(e) => {
          const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
          const end = contentSize.height - contentOffset.y - layoutMeasurement.height < 48 + room;
          if (end !== atEnd) setAtEnd(end);
        }}
        scrollEventThrottle={100}
      >
        {rows.map((r) => {
          if (r.turn === undefined) return <Markdown key={r.id} text={r.text} />;
          const t = r.turn;
          const a = t?.answer;
          return (
            <Turn
              key={r.id}
              // Every turn but the one whose actions are open steps back.
              dim={selected !== null && a?.runId !== selected}
              style={tall(r.id)}
              onPlace={place(r.id)}
            >
              <UserMessage
                id={r.id}
                text={r.text}
                message={t?.message ?? null}
                threadId={threadId}
                sentAt={r.id === lastId ? sentAt : 0}
                onFresh={setFreshId}
                onThreadGone={props.onThreadGone}
              />
              {t && a && (
                <Answer
                  answer={a}
                  saved={t.saved}
                  question={r.text}
                  isLatest={t.isLatest}
                  selected={selected === a.runId}
                  onPick={props.onPick}
                  onRetry={async () => {
                    const modelId = await permittedModel();
                    if (modelId) await actions.retry(threadId, r.id, modelId);
                  }}
                  onContinue={async () => {
                    if (await permittedModel(a.modelId)) await actions.continueAnswer(threadId, a);
                  }}
                />
              )}
            </Turn>
          );
        })}
        <AiNote />
      </ScrollView>
      {!atEnd && (
        <Appear style={[styles.jumpBox, { bottom: room + space.small }]}>
          <Press
            onPress={() => scroller.current?.scrollToEnd({ animated: !still })}
            style={[styles.jump, { backgroundColor: color.raised }]}
          >
            <Icon name="latest" color={color.text} small />
            <Text variant="meta">Jump to latest</Text>
          </Press>
        </Appear>
      )}
    </View>
  );
}

type ShownTurn = Extract<ReturnType<typeof turns>[number], { kind: "turn" }>;

/**
 * One row of the page, in reading order. A message sent from here is a row from the moment it
 * is sent, under the id it keeps: when the thread's read catches up the same row carries on
 * (and what is on screen is not drawn again), now with what the thread knows about it.
 */
interface Row {
  id: string;
  text: string;
  /** A question's turn; null while only this screen knows of it. undefined: not a question. */
  turn: ShownTurn | null | undefined;
}

function rowsOf(view: ThreadView | undefined, unshown: readonly SentMessage[]): Row[] {
  const shown = view ? turns(view) : [];
  return [
    ...shown.map((t) => ({
      id: t.message.id,
      text: partsText(t.message.parts),
      turn: t.kind === "turn" ? t : undefined,
    })),
    ...unshown.map((m) => ({ id: m.messageId, text: m.text, turn: null })),
  ];
}

/** A question and its answer. It steps back while another answer's actions are open. */
function Turn(props: {
  dim: boolean;
  style: { minHeight: number } | undefined;
  onPlace: (y: number) => void;
  children: React.ReactNode;
}) {
  return (
    <Animated.View
      onLayout={(e) => props.onPlace(e.nativeEvent.layout.y)}
      style={[
        styles.turn,
        props.style,
        { opacity: props.dim ? DIMMED : 1 },
        { transitionProperty: "opacity", transitionDuration: MS.appear },
      ]}
    >
      {props.children}
    </Animated.View>
  );
}

/** What a message needs to tell whether it was sent from this screen a moment ago. */
interface Fresh {
  /** When the last message was sent from here; 0 if this one can't be it. */
  sentAt: number;
  onFresh: (messageId: string) => void;
}

function UserMessage(
  props: Fresh & {
    id: string;
    text: string;
    /** The thread's own record of it; null until the read has it. */
    message: ThreadMessage | null;
    threadId: string;
    onThreadGone: () => void;
  },
) {
  const m = props.message;
  return (
    <View style={styles.userTurn}>
      <Bubble
        text={props.text}
        messageId={props.id}
        sentAt={props.sentAt}
        onFresh={props.onFresh}
      />
      {m?.waiting && (
        <Text variant="meta" color="textMuted" style={styles.waiting}>
          Waiting to send
        </Text>
      )}
      {m && (
        <StaleWaiting threadId={props.threadId} message={m} onThreadGone={props.onThreadGone} />
      )}
    </View>
  );
}

/** A message you wrote. On screen counts as shown for the echo timing. */
function Bubble(props: Fresh & { text: string; messageId: string }) {
  const { color } = useTheme();
  const { timings } = useServices();
  const { sentAt, onFresh, messageId } = props;
  useLayoutEffect(() => timings.shown(messageId), [timings, messageId]);
  // Decided once, as it is first drawn: was this sent from here a moment ago? The bubble is
  // the same one from then on (the thread's read does not draw it again), so it rises once.
  const [rise] = useState(() => sentAt > 0 && Date.now() - sentAt < FRESH_MS);
  useEffect(() => {
    if (rise) onFresh(messageId);
  }, [rise, onFresh, messageId]);
  return (
    <Appear on={rise} rise={SEND_RISE} style={styles.bubbleRow}>
      <View
        accessibilityLabel={`You: ${props.text}`}
        style={[styles.bubble, { backgroundColor: color.surface }]}
      >
        <Text selectable>{props.text}</Text>
      </View>
    </Appear>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  column: { paddingHorizontal: space.page, paddingTop: TOP_GAP, gap: space.block },
  turn: { gap: space.page },
  userTurn: { alignItems: "flex-end", gap: space.tight },
  bubbleRow: { alignSelf: "flex-end", maxWidth: "100%", paddingLeft: 36 },
  bubble: { borderRadius: radius.bubble, paddingHorizontal: space.base, paddingVertical: 10 },
  waiting: { paddingRight: space.tight },
  jumpBox: { position: "absolute", alignSelf: "center" },
  jump: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.tight,
    minHeight: size.tap.ios,
    paddingHorizontal: space.base,
    borderRadius: radius.chip,
  },
});
