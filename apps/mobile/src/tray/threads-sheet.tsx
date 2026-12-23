import { THREAD_STATE_LABEL, type ThreadSummary, threadList } from "@prism/client";
import { useLiveQuery } from "@prism/client/react";
import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { type Ref, useEffect, useMemo, useRef } from "react";
import { type GestureResponderEvent, type HostInstance, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useServices } from "@/app-context";
import { Icon } from "@/components/icon";
import { Press } from "@/components/press";
import { SyncLine } from "@/components/sync-line";
import { Text } from "@/components/text";
import { useGuest } from "@/guest";
import { radius, size, useTheme } from "@/theme";
import { rowTime } from "@/utils/row-time";

type Item = { kind: "heading"; title: string } | { kind: "thread"; thread: ThreadSummary };

/** The sheet's heading. A drag anywhere on it moves the sheet. */
export function ThreadsHead(props: {
  onNew: (e: GestureResponderEvent) => void;
  onClose: () => void;
  /** Where a screen reader lands when the sheet opens. */
  landRef?: Ref<HostInstance> | undefined;
}) {
  const { color } = useTheme();
  return (
    <View style={styles.head}>
      {/* The handle is also a button, so the sheet can be closed without a drag. */}
      <Press
        accessibilityLabel="Close threads"
        onPress={props.onClose}
        hitSlop={{ top: 8, bottom: 16, left: 24, right: 24 }}
        style={styles.grabBox}
        flat
      >
        <View style={[styles.grab, { backgroundColor: color.trayGrab }]} />
      </Press>
      <View style={styles.titleRow}>
        <Text
          ref={props.landRef}
          variant="title"
          color="onTray"
          accessibilityRole="header"
          style={styles.grow}
        >
          Threads
        </Text>
        <Press
          onPress={props.onNew}
          hitSlop={4}
          style={[styles.new, { backgroundColor: color.onTray }]}
        >
          <Icon name="compose" color={color.tray} small />
          <Text variant="ui" style={{ color: color.tray }}>
            New thread
          </Text>
        </Press>
      </View>
    </View>
  );
}

export interface ThreadsListProps {
  /** The thread on the page. */
  current: string | null;
  open: boolean;
  onOpen: (threadId: string, e: GestureResponderEvent) => void;
  onSettings: () => void;
  /** Whether the list is at its top, where a pull down moves the sheet instead. */
  onAtTop: (atTop: boolean) => void;
}

/**
 * Every thread, pinned first then newest first, with what is happening in each. The page has
 * no room for the sync line or Settings any more, so they are under this list: always in
 * view, never at the end of a scroll (Delete account is behind Settings).
 */
export function ThreadsList(props: ThreadsListProps) {
  const { app } = useServices();
  const { color } = useTheme();
  const insets = useSafeAreaInsets();
  const guest = useGuest();
  const threads = useLiveQuery(
    (store) => threadList(store, app.account.deviceId),
    [app.account.deviceId],
  );
  const items = useMemo(() => (threads ? sections(threads) : []), [threads]);
  const list = useRef<FlashListRef<Item>>(null);
  const atTop = useRef(true);
  const { open, onAtTop } = props;

  // It opens at its top every time, so a pull down closes it.
  useEffect(() => {
    if (!open) return;
    list.current?.scrollToOffset({ offset: 0, animated: false });
    atTop.current = true;
    onAtTop(true);
  }, [open, onAtTop]);

  return (
    <View style={styles.grow}>
      <FlashList
        ref={list}
        data={items}
        keyExtractor={(i) => (i.kind === "heading" ? `h:${i.title}` : i.thread.id)}
        getItemType={(i) => i.kind}
        extraData={props.current}
        renderItem={({ item }) =>
          item.kind === "heading" ? (
            <Text variant="meta" color="traySoft" accessibilityRole="header" style={styles.heading}>
              {item.title}
            </Text>
          ) : (
            <Row
              thread={item.thread}
              current={item.thread.id === props.current}
              onPress={(e) => props.onOpen(item.thread.id, e)}
            />
          )
        }
        ListEmptyComponent={
          threads ? (
            <Text variant="ui" color="traySoft" style={styles.empty}>
              Nothing here yet. Your threads are listed here once you ask something.
            </Text>
          ) : null
        }
        bounces={false}
        overScrollMode="never"
        scrollEventThrottle={16}
        onScroll={(e) => {
          const top = e.nativeEvent.contentOffset.y <= 0.5;
          if (top === atTop.current) return;
          atTop.current = top;
          onAtTop(top);
        }}
        contentContainerStyle={styles.rows}
      />
      <View
        style={[styles.foot, { borderColor: color.trayRaised, paddingBottom: insets.bottom + 8 }]}
      >
        {guest ? (
          // Nothing is kept or synced for nobody: what an account is for, and the way in.
          <View style={styles.guest}>
            <Text variant="ui" color="traySoft">
              Sign in to keep your threads, on your phone and the web.
            </Text>
            <Press
              accessibilityLabel="Sign in to Prism"
              onPress={() => guest.signIn("button")}
              style={[styles.new, styles.start, { backgroundColor: color.onTray }]}
            >
              <Text variant="ui" style={{ color: color.tray }}>
                Sign in
              </Text>
            </Press>
          </View>
        ) : (
          <SyncLine color="traySoft" />
        )}
        <Press onPress={props.onSettings} style={styles.settings}>
          <Icon name="settings" color={color.traySoft} />
          <Text variant="ui" color="onTray">
            Settings
          </Text>
        </Press>
      </View>
    </View>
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

function Row(props: {
  thread: ThreadSummary;
  current: boolean;
  onPress: (e: GestureResponderEvent) => void;
}) {
  const t = props.thread;
  const { color } = useTheme();
  const label = THREAD_STATE_LABEL[t.state] ?? (t.hasDraft ? "Draft" : null);
  const time = rowTime(t.lastActivityAt, Date.now());
  const lit = t.state === "answering" || t.state === "unread";
  return (
    <Press
      accessibilityLabel={[t.title, label, time].filter(Boolean).join(", ")}
      accessibilityState={{ selected: props.current }}
      onPress={props.onPress}
      style={[styles.row, props.current && { backgroundColor: color.trayRaised }]}
    >
      <Text
        variant="row"
        color="onTray"
        numberOfLines={1}
        style={t.state === "unread" ? styles.unread : undefined}
      >
        {t.title}
      </Text>
      <View style={styles.meta}>
        {/* The dot repeats what the words next to it say; it is never the only sign. */}
        {lit && <View style={[styles.dot, { backgroundColor: color.accent }]} />}
        <Text variant="meta" color="traySoft" numberOfLines={1} style={styles.tabular}>
          {[label, time].filter(Boolean).join(" · ")}
        </Text>
      </View>
    </Press>
  );
}

const styles = StyleSheet.create({
  head: { paddingHorizontal: 20, paddingBottom: 10 },
  grabBox: { alignSelf: "center", paddingTop: 9, paddingBottom: 12 },
  grab: { width: 36, height: 5, borderRadius: 3 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  grow: { flex: 1 },
  new: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    borderRadius: 20,
  },
  heading: { paddingHorizontal: 12, paddingTop: 16, paddingBottom: 6 },
  row: {
    minHeight: 60,
    justifyContent: "center",
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 18,
  },
  unread: { fontFamily: "Figtree_700Bold" },
  meta: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  tabular: { fontVariant: ["tabular-nums"] },
  empty: { paddingHorizontal: 12, paddingVertical: 24 },
  rows: { paddingHorizontal: 8, paddingBottom: 12 },
  foot: {
    gap: 4,
    paddingTop: 8,
    paddingHorizontal: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  guest: { gap: 10, paddingHorizontal: 12, paddingTop: 6, paddingBottom: 4 },
  start: { alignSelf: "flex-start" },
  settings: {
    minHeight: size.tap.android,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    borderRadius: radius.control,
  },
});
