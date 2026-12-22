import "@/polyfills";
import { WorkspaceProvider } from "@prism/client/react";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { ServicesProvider } from "@/app-context";
import { createPhoneSession } from "@/auth/expo";
import { Button } from "@/components/button";
import { Text } from "@/components/text";
import { SignIn } from "@/screens/sign-in";
import { space, useTheme } from "@/theme";
import { fontFiles } from "@/theme/fonts";
import { useBoot } from "@/use-boot";

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [fontsLoaded] = useFonts(fontFiles);
  const [session] = useState(createPhoneSession);
  const state = useBoot(session);
  const { color, name } = useTheme();
  const ready = fontsLoaded && state.status !== "loading";

  useEffect(() => {
    if (ready) void SplashScreen.hideAsync();
  }, [ready]);
  if (!ready) return null;

  return (
    <SafeAreaProvider>
      <StatusBar style={name === "dark" ? "light" : "dark"} />
      {state.status === "signedOut" ? (
        <SignIn onSignIn={state.signIn} />
      ) : state.status === "failed" ? (
        <View style={[styles.failed, { backgroundColor: color.page }]}>
          <Text>Prism couldn't open your threads on this phone.</Text>
          <Button kind="main" label="Try again" onPress={state.retry} />
        </View>
      ) : (
        <WorkspaceProvider workspace={state.services.app.workspace}>
          <ServicesProvider services={state.services}>
            <Stack
              screenOptions={{ headerShown: false, contentStyle: { backgroundColor: color.page } }}
            />
          </ServicesProvider>
        </WorkspaceProvider>
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  failed: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: space.base,
    padding: space.page,
  },
});
