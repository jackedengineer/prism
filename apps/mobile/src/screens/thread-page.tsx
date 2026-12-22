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

/** A message you just sent comes to rest this far under the bar. */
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
 * the one scroll Prism makes is to bring a message you just sent to the top.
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

  // The message just sent says so itself, the first time it is drawn (not again when the
  // database has it). It is then kept tall and brought to the top.
  const [freshId, setFreshId] = useState<string | null>(null);
  const risen = useRef(new Set<string>());
  const fresh = { sentAt, risen: risen.current, onFresh: setFreshId };

  // The one scroll: that message comes to the top, once, when it has a place.
  const tops = useRef(new Map<string, number>());
  const broughtUp = useRef<string | null>(null);
  const bringUp = () => {
    if (!freshId || broughtUp.current === freshId) return;
    const top = tops.current.get(freshId);
    if (top === undefined) return;
    broughtUp.current = freshId;
    scroller.current?.scrollTo({ y: Math.max(0, top - TOP_GAP), animated: !still });
  };
  useEffect(bringUp);
  const place = (id: string) => (y: number) => {
    tops.current.set(id, y);
    if (id === freshId) bringUp();
  };
  const list = view ? turns(view) : [];
  const lastId = unshown.at(-1)?.messageId ?? list.at(-1)?.message.id;
  // Tall enough that the new message can sit at the top with its answer growing under it.
  const tall = (id: string) =>
    id === freshId && id === lastId && viewport > 0
      ? { minHeight: viewport - room - TOP_GAP }
      : undefined;
  const dim = (runId: string | undefined) => selected !== null && runId !== selected;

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
        {list.map((t) =>
          t.kind === "message" ? (
            <Markdown key={t.message.id} text={partsText(t.message.parts)} />
          ) : (
            <Turn
              key={t.message.id}
              dim={dim(t.answer?.runId)}
              style={tall(t.message.id)}
              onPlace={place(t.message.id)}
            >
              <UserMessage
                message={t.message}
                threadId={threadId}
                fresh={t.message.id === lastId ? fresh : null}
                onThreadGone={props.onThreadGone}
              />
              {t.answer && (
                <Answer
                  answer={t.answer}
                  saved={t.saved}
                  question={partsText(t.message.parts)}
                  isLatest={t.isLatest}
                  selected={selected === t.answer.runId}
                  onPick={props.onPick}
                  onRetry={async () => {
                    const modelId = await permittedModel();
                    if (modelId) await actions.retry(threadId, t.message.id, modelId);
                  }}
                  onContinue={async () => {
                    const a = t.answer;
                    if (a && (await permittedModel(a.modelId)))
                      await actions.continueAnswer(threadId, a);
                  }}
                />
              )}
            </Turn>
          ),
        )}
        {unshown.map((m) => (
          <Turn
            key={m.messageId}
            dim={selected !== null}
            style={tall(m.messageId)}
            onPlace={place(m.messageId)}
          >
            <Bubble
              text={m.text}
              messageId={m.messageId}
              fresh={m.messageId === lastId ? fresh : null}
            />
          </Turn>
        ))}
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

/** What the thread's last message needs to tell whether it was sent a moment ago. */
interface Fresh {
  sentAt: number;
  /** Messages that have already risen in. */
  risen: Set<string>;
  onFresh: (messageId: string) => void;
}

function UserMessage(props: {
  message: ThreadMessage;
  threadId: string;
  fresh: Fresh | null;
  onThreadGone: () => void;
}) {
  const m = props.message;
  return (
    <View style={styles.userTurn}>
      <Bubble text={partsText(m.parts)} messageId={m.id} fresh={props.fresh} />
      {m.waiting && (
        <Text variant="meta" color="textMuted" style={styles.waiting}>
          Waiting to send
        </Text>
      )}
      <StaleWaiting threadId={props.threadId} message={m} onThreadGone={props.onThreadGone} />
    </View>
  );
}

/** A message you wrote. On screen counts as shown for the echo timing. */
function Bubble(props: { text: string; messageId: string; fresh: Fresh | null }) {
  const { color } = useTheme();
  const { timings } = useServices();
  const { fresh, messageId } = props;
  useLayoutEffect(() => timings.shown(messageId), [timings, messageId]);
  // Decided once, as it is first drawn: was this sent from here a moment ago?
  const [rise] = useState(
    () =>
      fresh !== null &&
      fresh.sentAt > 0 &&
      Date.now() - fresh.sentAt < FRESH_MS &&
      !fresh.risen.has(messageId),
  );
  useEffect(() => {
    if (!rise || !fresh) return;
    fresh.risen.add(messageId);
    fresh.onFresh(messageId);
  }, [rise, fresh, messageId]);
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
