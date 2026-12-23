import "@/polyfills";
import { AnsweringProvider, WorkspaceProvider } from "@prism/client/react";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ServicesProvider } from "@/app-context";
import { createPhoneSession } from "@/auth/expo";
import { AllowanceProvider } from "@/components/allowance";
import { Button } from "@/components/button";
import { PermissionSheet } from "@/components/permission-sheet";
import { Text } from "@/components/text";
import { GuestProvider } from "@/guest";
import { reporter, startErrorReporting, withErrorReporting } from "@/observability";
import { space, useTheme } from "@/theme";
import { fontFiles } from "@/theme/fonts";
import { useBoot } from "@/use-boot";

startErrorReporting();
// Uncaught errors reach the reporter (and Sentry, when it has a DSN) before the app's own
// handler shows its red screen in development.
const previous = ErrorUtils.getGlobalHandler();
ErrorUtils.setGlobalHandler((err, fatal) => {
  reporter.capture(err, { event: "mobile.uncaught", fatal: !!fatal });
  previous(err, fatal);
});

void SplashScreen.preventAutoHideAsync();

function RootLayout() {
  const [fontsLoaded] = useFonts(fontFiles);
  const [session] = useState(createPhoneSession);
  const state = useBoot(session);
  const { color, name } = useTheme();
  const ready = fontsLoaded && state.status !== "loading";

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return null;
  const screens = (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.page } }} />
  );

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <StatusBar style={name === "dark" ? "light" : "dark"} />
        {state.status === "failed" ? (
          <View style={[styles.failed, { backgroundColor: color.page }]}>
            <Text>Prism couldn't open your threads on this phone.</Text>
            <Button kind="main" label="Try again" onPress={state.retry} />
          </View>
        ) : (
          // Signed in or not, the same screens (ADR 0007, decision 1). Each is drawn afresh for
          // whoever it is for: nothing a guest had on screen is shown to the account, or back.
          <WorkspaceProvider key={state.status} workspace={state.services.app.workspace}>
            <ServicesProvider services={state.services}>
              <AnsweringProvider
                actions={state.services.actions}
                renderRequest={(r) => <PermissionSheet key={r.company.id} request={r} />}
              >
                {state.status === "signedOut" ? (
                  <GuestProvider signIn={state.signIn} note={state.note}>
                    {screens}
                  </GuestProvider>
                ) : (
                  <AllowanceProvider>{screens}</AllowanceProvider>
                )}
              </AnsweringProvider>
            </ServicesProvider>
          </WorkspaceProvider>
        )}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  failed: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: space.base,
    padding: space.page,
  },
});

export default withErrorReporting(RootLayout);
