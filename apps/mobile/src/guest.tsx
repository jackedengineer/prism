import { carry, whatToDo } from "@prism/client";
import { PAGES } from "@prism/protocol";
import * as WebBrowser from "expo-web-browser";
import { createContext, type ReactNode, useCallback, useContext, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { Button } from "@/components/button";
import { Press } from "@/components/press";
import { Sheet } from "@/components/sheet";
import { Text } from "@/components/text";
import { PRISM_URL } from "@/config";
import { size, space } from "@/theme";

/** What someone was doing when they were asked to sign in. */
export type SignInReason = "button" | "send" | "model" | "thread";

export interface Guest {
  /** Opens the sign-in sheet, saying why it is being asked for. */
  signIn: (why: SignInReason) => void;
  /** They signed out on this phone a moment ago, or their account was deleted. Said once. */
  note: "signedOut" | "deleted" | null;
}

const GuestContext = createContext<Guest | null>(null);

/** Null when someone is signed in. */
export function useGuest(): Guest | null {
  return useContext(GuestContext);
}

const TITLE: Record<SignInReason, string> = {
  button: "Sign in to Prism",
  send: "Sign in to send your message",
  model: "Sign in to choose a model",
  thread: "Sign in to open this thread",
};
const WHY: Record<SignInReason, string> = {
  button: "Your threads are kept on your account, on your phone and the web.",
  send: "It stays in the box, and is sent as soon as you’re in.",
  model: "The model you choose is kept on your account.",
  thread: "Threads are kept on the account they were written in.",
};

/**
 * The app while nobody is signed in (ADR 0007, decisions 1 and 2). Everything is where it
 * will be afterwards; what needs an account asks for one in a sheet on the same screen, and
 * what was typed goes with the person into the app they sign in to.
 */
export function GuestProvider(props: {
  /** Opens the secure sign-in page. True once signed in and the account is open. */
  signIn: () => Promise<boolean>;
  note?: Guest["note"];
  children: ReactNode;
}) {
  const [why, setWhy] = useState<SignInReason | null>(null);
  const note = props.note ?? null;
  const signIn = useCallback((reason: SignInReason) => setWhy(reason), []);
  const guest = useMemo(() => ({ signIn, note }), [signIn, note]);
  return (
    <GuestContext.Provider value={guest}>
      {props.children}
      {why && <SignInSheet why={why} signIn={props.signIn} onClose={() => setWhy(null)} />}
    </GuestContext.Provider>
  );
}

/**
 * The one way in, for now (brief A7 step 2): Prism's own page in the system browser, where
 * Google signs you in. The age and terms line is in the same scroll as the button, as both
 * stores ask. Closing the sheet in any way means not now.
 */
function SignInSheet(props: {
  why: SignInReason;
  signIn: () => Promise<boolean>;
  onClose: () => void;
}) {
  const { why } = props;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const go = async () => {
    setBusy(true);
    setError(null);
    // Set before the account opens: the message box that takes it is drawn as it does.
    carry.thenSend(why === "send");
    try {
      if (await props.signIn()) return props.onClose();
      carry.thenSend(false); // they closed the page without signing in
    } catch (err) {
      carry.thenSend(false);
      setError(`That didn’t work. ${whatToDo(err)}`);
    }
    setBusy(false);
  };
  const close = () => {
    if (busy) return;
    carry.thenSend(false);
    props.onClose();
  };

  return (
    <Sheet label={TITLE[why]} onClose={close}>
      <Text variant="lead" accessibilityRole="header">
        {TITLE[why]}
      </Text>
      <Text variant="ui" color="textSoft">
        {WHY[why]} Prism opens a secure page to sign you in.
      </Text>
      {error && (
        <Text variant="ui" color="danger" accessibilityRole="alert">
          {error}
        </Text>
      )}
      <Button
        kind="main"
        label={busy ? "Signing in" : "Continue with Google"}
        disabled={busy}
        onPress={() => void go()}
      />
      <Text variant="small" color="textMuted">
        By continuing you confirm you are 18 or over and accept the Terms.
      </Text>
      <View style={styles.links}>
        <PageLink label="Terms" path={PAGES.terms} />
        <PageLink label="Privacy policy" path={PAGES.privacy} />
      </View>
      <Button label="Not now" disabled={busy} onPress={close} />
    </Sheet>
  );
}

function PageLink(props: { label: string; path: string }) {
  return (
    <Press
      flat
      accessibilityRole="link"
      onPress={() => void WebBrowser.openBrowserAsync(`${PRISM_URL}${props.path}`)}
      style={styles.link}
    >
      <Text variant="small" style={styles.underlined}>
        {props.label}
      </Text>
    </Press>
  );
}

const styles = StyleSheet.create({
  links: { flexDirection: "row", gap: space.block, marginTop: -space.small },
  link: { minHeight: size.tap.android, justifyContent: "center" },
  underlined: { textDecorationLine: "underline" },
});
