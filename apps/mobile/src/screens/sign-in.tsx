import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button } from "@/components/button";
import { Text } from "@/components/text";
import { space, useTheme } from "@/theme";

/**
 * Brief A7 step 2, on the phone: one way in for now. Sign-in opens Prism's own page in the
 * system browser, where Google signs you in; the age and terms line sits under the button.
 */
export function SignIn(props: { onSignIn: () => Promise<boolean> }) {
  const { color } = useTheme();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const go = async () => {
    setBusy(true);
    setError(null);
    try {
      await props.onSignIn();
    } catch {
      setError("That didn't work. Check your connection and try again.");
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
        <Text variant="lead">Ask several AI models at once and see where they differ.</Text>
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
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, paddingHorizontal: space.page, paddingTop: space.base },
  body: { flex: 1, justifyContent: "center", gap: space.base },
});
