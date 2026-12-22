import {
  openEnd,
  partsText,
  type ThreadMessage,
  threadTitle,
  threadView,
  turns,
} from "@prism/client";
import { useAnswering, useLiveQuery } from "@prism/client/react";
import { router } from "expo-router";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  AccessibilityInfo,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useServices } from "@/app-context";
import { AiNote } from "@/components/ai-note";
import { Answer } from "@/components/answer";
import { Button } from "@/components/button";
import { Composer } from "@/components/composer";
import { Icon } from "@/components/icon";
import { Markdown } from "@/components/markdown";
import { SyncLine } from "@/components/sync-line";
import { Text } from "@/components/text";
import { ThreadOptions } from "@/components/thread-options";
import { radius, size, space, useTheme } from "@/theme";

/**
 * A thread (brief A2). The page never scrolls by itself while an answer arrives; the one
 * scroll Prism makes is to the end when you send.
 */
export function Thread(props: { threadId: string }) {
  const { threadId } = props;
  const { actions } = useServices();
  const { permittedModel } = useAnswering();
  const { color } = useTheme();
  const view = useLiveQuery((store) => threadView(store, threadId), [threadId]);
  const sent = useSyncExternalStore(actions.sent.subscribe, () => actions.sent.of(threadId));
  const { unshown, answering, stopRunId } = openEnd(view, sent);
  const scroller = useRef<ScrollViewInstance>(null);
  const [atEnd, setAtEnd] = useState(true);
  const shownIds = useMemo(() => (view ? new Set(view.path.map((m) => m.id)) : null), [view]);
  const headStatus = view?.thread.head_message_id
    ? view.answers.get(view.thread.head_message_id)?.status
    : undefined;

  useEffect(() => {
    if (shownIds) actions.sent.settle(threadId, shownIds);
  }, [shownIds, actions, threadId]);

  // Seen it: clear the unread mark here and on the user's other devices (§8).
  useEffect(() => {
    if (!view || answering) return;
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

  if (view === null) {
    return (
      <SafeAreaView style={[styles.page, styles.missing, { backgroundColor: color.page }]}>
        <Text>This thread doesn't exist, or it was deleted.</Text>
        <Button label="Go to Home" onPress={() => router.back()} />
      </SafeAreaView>
    );
  }

  const title = threadTitle(view, unshown);
  return (
    <SafeAreaView edges={["top", "bottom"]} style={[styles.page, { backgroundColor: color.page }]}>
      <View style={[styles.bar, { borderColor: color.line }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Home"
          onPress={() => router.back()}
          hitSlop={8}
          style={styles.back}
        >
          <Icon name="back" color={color.text} />
        </Pressable>
        <Text variant="ui" numberOfLines={1} accessibilityRole="header" style={styles.grow}>
          {title}
        </Text>
        {view && <ThreadOptions view={view} title={title} />}
      </View>
      {/* Android draws edge to edge, so its window no longer shrinks for the keyboard either. */}
      <KeyboardAvoidingView behavior="padding" style={styles.grow}>
        <ScrollView
          ref={scroller}
          keyboardDismissMode="interactive"
          contentContainerStyle={styles.column}
          onScroll={(e) => {
            const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
            setAtEnd(contentSize.height - contentOffset.y - layoutMeasurement.height < 48);
          }}
          scrollEventThrottle={100}
        >
          {view &&
            turns(view).map((t) =>
              t.kind === "message" ? (
                <Markdown key={t.message.id} text={partsText(t.message.parts)} />
              ) : (
                <View key={t.message.id} style={styles.turn}>
                  <UserMessage message={t.message} />
                  {t.answer && (
                    <Answer
                      answer={t.answer}
                      saved={t.saved}
                      question={partsText(t.message.parts)}
                      isLatest={t.isLatest}
                      onRetry={async () => {
                        const modelId = await permittedModel();
                        if (modelId) await actions.retry(view.thread.id, t.message.id, modelId);
                      }}
                      onContinue={async () => {
                        const a = t.answer;
                        if (a && (await permittedModel(a.modelId)))
                          await actions.continueAnswer(view.thread.id, a);
                      }}
                    />
                  )}
                </View>
              ),
            )}
          {unshown.map((m) => (
            <View key={m.messageId} style={styles.turn}>
              <Bubble text={m.text} messageId={m.messageId} />
              <Text color="textMuted">Starting</Text>
            </View>
          ))}
        </ScrollView>
        {!atEnd && (
          <Pressable
            accessibilityRole="button"
            onPress={() => scroller.current?.scrollToEnd({ animated: true })}
            style={[styles.jump, { backgroundColor: color.raised, borderColor: color.line }]}
          >
            <Icon name="latest" color={color.text} small />
            <Text variant="meta">Jump to latest</Text>
          </Pressable>
        )}
        <View style={styles.dock}>
          <SyncLine />
          <Composer
            threadId={threadId}
            answering={answering}
            onStop={() => stopRunId && void actions.stop(stopRunId)}
            onSend={async (text, modelId) => {
              if (!view) return;
              await actions.reply(view, text, modelId);
              requestAnimationFrame(() => scroller.current?.scrollToEnd({ animated: true }));
            }}
          />
          <AiNote />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function UserMessage(props: { message: ThreadMessage }) {
  const m = props.message;
  return (
    <View style={styles.userTurn}>
      <Bubble text={partsText(m.parts)} messageId={m.id} />
      {m.waiting && (
        <Text variant="meta" color="textMuted" style={styles.waiting}>
          Waiting to send
        </Text>
      )}
    </View>
  );
}

/** A message you wrote. On screen counts as shown for the echo timing. */
function Bubble(props: { text: string; messageId: string }) {
  const { color } = useTheme();
  const { timings } = useServices();
  useLayoutEffect(() => timings.shown(props.messageId), [timings, props.messageId]);
  return (
    <View
      accessibilityLabel={`You: ${props.text}`}
      style={[styles.bubble, { backgroundColor: color.surface }]}
    >
      <Text selectable>{props.text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  grow: { flex: 1 },
  missing: { alignItems: "center", justifyContent: "center", gap: space.base, padding: space.page },
  bar: {
    minHeight: size.headerHeight,
    flexDirection: "row",
    alignItems: "center",
    gap: space.tight,
    paddingRight: space.tight,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  back: {
    width: size.tap.android,
    height: size.tap.android,
    alignItems: "center",
    justifyContent: "center",
  },
  column: {
    paddingHorizontal: space.page,
    paddingTop: space.base,
    paddingBottom: space.turn,
    gap: space.turn,
  },
  turn: { gap: space.base },
  userTurn: { alignItems: "flex-end", gap: space.tight },
  bubble: {
    maxWidth: "88%",
    borderRadius: radius.field,
    paddingHorizontal: space.medium,
    paddingVertical: space.small,
  },
  waiting: { paddingRight: space.tight },
  jump: {
    position: "absolute",
    alignSelf: "center",
    bottom: 96,
    flexDirection: "row",
    alignItems: "center",
    gap: space.tight,
    minHeight: size.tap.ios,
    paddingHorizontal: space.medium,
    borderRadius: radius.control,
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
  dock: { paddingHorizontal: space.small, paddingVertical: space.small, gap: space.small },
});
