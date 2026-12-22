import { THREAD_STATE_LABEL, type ThreadSummary, threadList } from "@prism/client";
import { useAnswering, useLiveQuery } from "@prism/client/react";
import { FlashList } from "@shopify/flash-list";
import { router } from "expo-router";
import { useMemo } from "react";
import { Alert, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useServices } from "@/app-context";
import { AiNote } from "@/components/ai-note";
import { Composer } from "@/components/composer";
import { SyncLine } from "@/components/sync-line";
import { Text } from "@/components/text";
import { size, space, useTheme } from "@/theme";
import { rowTime } from "@/utils/row-time";

type Item = { kind: "heading"; title: string } | { kind: "thread"; thread: ThreadSummary };

const EXAMPLES = [
  "Compare usage-based and seat pricing for a developer tool",
  "Summarise the trade-offs of local-first sync in five bullet points",
  "Write a SQL query that finds customers who churned last quarter",
];

/** Home (brief A1): pinned and recent threads, newest first, and the composer under the thumb. */
export function Home() {
  const { app, actions, signOut } = useServices();
  const { permittedModel } = useAnswering();
  const { color } = useTheme();
  const threads = useLiveQuery(
    (store) => threadList(store, app.account.deviceId),
    [app.account.deviceId],
  );
  const items = useMemo(() => (threads ? sections(threads) : []), [threads]);

  const start = async (text: string, modelId: string) => {
    const id = await actions.startThread(text, modelId);
    router.push({ pathname: "/thread/[id]", params: { id } });
  };
  const startExample = async (text: string) => {
    const modelId = await permittedModel();
    if (modelId) await start(text, modelId);
  };

  const account = () =>
    Alert.alert("Account", undefined, [
      { text: "Sign out", style: "destructive", onPress: () => void signOut() },
      { text: "Cancel", style: "cancel" },
    ]);

  return (
    <SafeAreaView edges={["top", "bottom"]} style={[styles.page, { backgroundColor: color.page }]}>
      <View style={styles.bar}>
        <Text variant="heading" accessibilityRole="header">
          Prism
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={account}
          hitSlop={8}
          style={styles.barButton}
        >
          <Text variant="ui" color="textSoft">
            Account
          </Text>
        </Pressable>
      </View>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.grow}
      >
        {threads !== undefined && threads.length === 0 ? (
          <View style={styles.empty}>
            <Text variant="lead" accessibilityRole="header">
              Ask several AI models once. Keep the best answer.
            </Text>
            <Text color="textSoft">Try one of these, or write your own below.</Text>
            {EXAMPLES.map((e) => (
              <Pressable
                key={e}
                accessibilityRole="button"
                onPress={() => void startExample(e)}
                style={({ pressed }) => [
                  styles.example,
                  {
                    borderColor: color.line,
                    backgroundColor: pressed ? color.surface : color.raised,
                  },
                ]}
              >
                <Text variant="ui">{e}</Text>
              </Pressable>
            ))}
          </View>
        ) : (
          <FlashList
            data={items}
            keyExtractor={(i) => (i.kind === "heading" ? `h:${i.title}` : i.thread.id)}
            getItemType={(i) => i.kind}
            renderItem={({ item }) =>
              item.kind === "heading" ? (
                <Text
                  variant="meta"
                  color="textMuted"
                  accessibilityRole="header"
                  style={styles.heading}
                >
                  {item.title}
                </Text>
              ) : (
                <Row thread={item.thread} />
              )
            }
            keyboardDismissMode="on-drag"
            contentContainerStyle={styles.list}
          />
        )}
        <View style={styles.dock}>
          <SyncLine />
          <Composer threadId={null} answering={false} onSend={start} />
          <AiNote />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function sections(threads: ThreadSummary[]): Item[] {
  const pinned = threads.filter((t) => t.pinned);
  const recent = threads.filter((t) => !t.pinned);
  return [
    ...(pinned.length ? [{ kind: "heading", title: "Pinned" } as const] : []),
    ...pinned.map((thread) => ({ kind: "thread", thread }) as const),
    ...(recent.length ? [{ kind: "heading", title: "Recent" } as const] : []),
    ...recent.map((thread) => ({ kind: "thread", thread }) as const),
  ];
}

function Row(props: { thread: ThreadSummary }) {
  const t = props.thread;
  const { color } = useTheme();
  const label = THREAD_STATE_LABEL[t.state] ?? (t.hasDraft ? "Draft" : null);
  const time = rowTime(t.lastActivityAt, Date.now());
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[t.title, label, time].filter(Boolean).join(", ")}
      onPress={() => router.push({ pathname: "/thread/[id]", params: { id: t.id } })}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: color.surface }]}
    >
      <View style={styles.grow}>
        <Text
          variant="ui"
          numberOfLines={1}
          style={t.state === "unread" ? styles.unread : undefined}
        >
          {t.title}
        </Text>
        {label && (
          <Text
            variant="meta"
            color={t.state === "failed" ? "danger" : "textMuted"}
            numberOfLines={1}
          >
            {label}
          </Text>
        )}
      </View>
      <Text variant="meta" color="textMuted">
        {time}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  grow: { flex: 1 },
  bar: {
    height: size.headerHeight,
    paddingHorizontal: space.page,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  barButton: { minHeight: size.tap.android, justifyContent: "center" },
  list: { paddingHorizontal: space.small, paddingBottom: space.base },
  heading: { paddingHorizontal: space.medium, paddingTop: space.block, paddingBottom: space.small },
  row: {
    minHeight: size.tap.android + space.base,
    paddingHorizontal: space.medium,
    paddingVertical: space.small,
    flexDirection: "row",
    alignItems: "center",
    gap: space.medium,
    borderRadius: 10,
  },
  unread: { fontFamily: "Commissioner_700Bold" },
  empty: { flex: 1, paddingHorizontal: space.page, justifyContent: "center", gap: space.medium },
  example: { borderWidth: StyleSheet.hairlineWidth * 2, borderRadius: 14, padding: space.medium },
  dock: {
    paddingHorizontal: space.small,
    paddingTop: space.small,
    paddingBottom: space.small,
    gap: space.small,
  },
});
