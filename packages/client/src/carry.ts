/**
 * What someone typed before signing in, carried into the app they sign in to (ADR 0006,
 * decision 11). The interface they typed in is replaced by the one for their account, so the
 * words are handed over here: kept in memory only, taken once. They are never saved, except
 * in the tab's own storage for the trip to Google's sign-in page and back (ADR 0008).
 */
export interface Carried {
  text: string;
  /** They were sending it when they were asked to sign in: send it once they are in. */
  send: boolean;
}

let text = "";
let send = false;

export const carry = {
  /** The message box as it is now, while nobody is signed in. */
  keep(now: string): void {
    text = now;
  },
  /** Signing in was asked for by Send, so sending is what happens next. */
  thenSend(yes: boolean): void {
    send = yes;
  },
  /**
   * What is being carried, left where it is. For a sign-in that leaves the page and comes
   * back (Google's own page on an iPhone), which has to hand the words to itself.
   */
  held(): Carried | null {
    return text.trim() === "" ? null : { text, send };
  },
  /** What was carried, once. Null when the box was empty. */
  take(): Carried | null {
    const carried = text.trim() === "" ? null : { text, send };
    text = "";
    send = false;
    return carried;
  },
};
