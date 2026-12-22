import { useLocalSearchParams } from "expo-router";
import { Thread } from "@/screens/thread";

export default function ThreadRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Thread key={id} threadId={id} />;
}
