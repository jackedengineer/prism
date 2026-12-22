import { Redirect, useLocalSearchParams } from "expo-router";

/** Links to a thread still work: they open the one screen with that thread on its page. */
export default function ThreadRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Redirect href={{ pathname: "/", params: { thread: id } }} />;
}
