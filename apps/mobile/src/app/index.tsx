import { useLocalSearchParams } from "expo-router";
import { Chat } from "@/screens/chat";

/** Home, or the thread a link asked for. Everything after that happens on this one screen. */
export default function Index() {
  const { thread } = useLocalSearchParams<{ thread?: string }>();
  return <Chat key={thread ?? "home"} initialThreadId={thread ?? null} />;
}
