import { allowanceView } from "@prism/client";
import { type AllowanceState, useAllowanceRead } from "@prism/client/react";
import { createContext, type ReactNode, useContext } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { useServices } from "@/app-context";
import { radius, space, useTheme } from "@/theme";
import { Text } from "./text";

const AllowanceContext = createContext<AllowanceState | null>(null);

/** The app is in front again. */
function onLooked(again: () => void): () => void {
  const sub = AppState.addEventListener("change", (s) => {
    if (s === "active") again();
  });
  return () => sub.remove();
}

/**
 * Today's use of the day's allowance, for every signed-in screen (ADR 0006, decision 19; ADR
 * 0007, decision 4). The server's count, read by the hook the web uses: answers from the
 * web count here too.
 */
export function AllowanceProvider(props: { children: ReactNode }) {
  const { app, account } = useServices();
  const value = useAllowanceRead({
    read: () => account.allowance(app.account.workspaceId),
    onLooked,
    onFailed: (err, ms) => app.log.warn("allowance.read_failed", { err, ms }),
  });
  return <AllowanceContext.Provider value={value}>{props.children}</AllowanceContext.Provider>;
}

/** Null for someone who isn't signed in: nothing is counted for them. */
export function useAllowance(): AllowanceState | null {
  return useContext(AllowanceContext);
}

/**
 * By the message box: what is left once most of the day's allowance is used, and when it is
 * used up, that it is and when to come back. The box is never locked: what was typed stays,
 * and the server is the one that decides.
 */
export function AllowanceNote() {
  const today = useAllowance()?.today;
  const { color } = useTheme();
  if (!today) return null;
  const view = allowanceView(today, Date.now());
  if (!view.note) return null;
  if (view.state !== "out") {
    return (
      <Text variant="small" color="textMuted">
        {view.note}
      </Text>
    );
  }
  return (
    <View accessibilityLiveRegion="polite" style={[styles.out, { backgroundColor: color.surface }]}>
      <Text variant="small">{view.note}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  out: {
    paddingVertical: space.small,
    paddingHorizontal: space.medium,
    borderRadius: radius.field,
  },
});
