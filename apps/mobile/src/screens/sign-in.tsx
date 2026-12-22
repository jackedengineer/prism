import { whatToDo } from "@prism/client";
import { PAGES } from "@prism/protocol";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button } from "@/components/button";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import { PRISM_URL } from "@/config";
import { size, space, useTheme } from "@/theme";

/**
 * Brief A7 step 2, on the phone: one way in for now. Sign-in opens Prism's own page in the
 * system browser, where Google signs you in; the age and terms line sits under the button.
 */
export function SignIn(props: {
  onSignIn: () => Promise<boolean>;
  /** The account that was here is gone; say so before offering a new start. */
  deleted?: boolean;
}) {
  const { color } = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      await props.onSignIn();
    } catch (err) {
      setError(`That didn’t work. ${whatToDo(err)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.page, { backgroundColor: color.page }]}>
      <Text variant="heading" accessibilityRole="header">
        Prism
      </Text>
      <View style={styles.body}>
        {props.deleted && (
          <Text accessibilityRole="alert" color="textSoft">
            Your account is deleted. If you sign in again, you start with a new, empty one.
          </Text>
        )}
        <Text variant="lead">Ask Claude. Keep every answer, on your phone and the web.</Text>
        <Text color="textSoft">
          Sign in or create an account. Prism opens a secure page to do it.
        </Text>
        {error && (
          <Text accessibilityRole="alert" color="danger">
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
      </View>
    </SafeAreaView>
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
  page: { flex: 1, paddingHorizontal: space.page, paddingTop: space.base },
  body: { flex: 1, justifyContent: "center", gap: space.base },
  links: { flexDirection: "row", gap: space.block, marginTop: -space.small },
  link: { minHeight: size.tap.android, justifyContent: "center" },
  underlined: { textDecorationLine: "underline" },
});
