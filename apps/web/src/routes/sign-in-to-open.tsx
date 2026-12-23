import { useGuest } from "../components/guest";
import { Topbar } from "../components/topbar";

/** A link to a thread, opened while nobody is signed in. Signing in opens it, in place. */
export function SignInToOpen() {
  const guest = useGuest();
  return (
    <main className="thread">
      <Topbar />
      <div className="blank">
        <h1>Sign in to open this thread</h1>
        <p>
          Threads are kept on the account they were written in. Sign in to it, and this one opens
          here.
        </p>
        <button type="button" className="btn btn-ink" onClick={() => guest?.signIn("thread")}>
          Sign in
        </button>
      </div>
    </main>
  );
}
