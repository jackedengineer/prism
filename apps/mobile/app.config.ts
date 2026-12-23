import type { ConfigContext, ExpoConfig } from "expo/config";

/**
 * Which installed apps an over-the-air update may reach (ADR 0009). app.json holds everything
 * else; this only decides the runtime version, by who the bundle is for.
 *
 * - Expo Go, and the staging test build: one runtime per Expo SDK, the only kind Expo Go opens.
 * - Production builds, and updates for them (`PRISM_RUNTIME=fingerprint`, set by the
 *   production profile in eas.json): a hash of the app's native parts. An update then reaches
 *   only builds made from the same native code, however many older builds are still installed.
 */
export default ({ config }: ConfigContext): ExpoConfig => ({
  ...(config as ExpoConfig),
  runtimeVersion: {
    policy: process.env.PRISM_RUNTIME === "fingerprint" ? "fingerprint" : "sdkVersion",
  },
});
