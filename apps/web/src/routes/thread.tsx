import { threadRoute } from "../router";

export function ThreadScreen() {
  const { threadId } = threadRoute.useParams();
  return <main className="mx-auto max-w-[70ch] p-6">{threadId}</main>;
}
