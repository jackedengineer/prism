import Constants, { ExecutionEnvironment } from "expo-constants";
import {
  CryptoDigestAlgorithm,
  CryptoEncoding,
  digestStringAsync,
  getRandomBytes,
} from "expo-crypto";
import * as Linking from "expo-linking";
import * as SecureStore from "expo-secure-store";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";
import { PRISM_URL } from "@/config";
import { appRedirect } from "./redirect";
import { type AuthBrowser, PhoneSession, type PkceCrypto, type SecretStore } from "./session";

/** The phone's keychain (iOS) or Keystore-backed storage (Android), this device only. */
const secureStore: SecretStore = {
  get: (k) => SecureStore.getItemAsync(k),
  set: (k, v) =>
    SecureStore.setItemAsync(k, v, {
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
    }),
  remove: (k) => SecureStore.deleteItemAsync(k),
};

const expoCrypto: PkceCrypto = {
  random: (n) => getRandomBytes(n),
  sha256: async (text) =>
    (
      await digestStringAsync(CryptoDigestAlgorithm.SHA256, text, {
        encoding: CryptoEncoding.BASE64,
      })
    )
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, ""),
};

/** An auth session browser: it shares no cookies with the app and closes on the redirect. */
const browser: AuthBrowser = (url, redirect) => WebBrowser.openAuthSessionAsync(url, redirect);

export function createPhoneSession(): PhoneSession {
  return new PhoneSession({
    apiUrl: PRISM_URL,
    webUrl: PRISM_URL,
    redirect: appRedirect({
      created: Linking.createURL("auth"),
      expoGo: Constants.executionEnvironment === ExecutionEnvironment.StoreClient,
      devServer: !!Constants.expoGoConfig?.developer,
      projectId: Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId,
    }),
    platform: Platform.OS === "ios" ? "ios" : "android",
    secrets: secureStore,
    browser,
    crypto: expoCrypto,
  });
}
