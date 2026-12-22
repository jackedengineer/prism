/** The EAS Update channel this app is published to for testing (see mobile-eas.yml). */
const EXPO_GO_CHANNEL = "preview";

/**
 * Where the sign-in page returns to. The server hands codes only to addresses it lists, so
 * this must match APP_REDIRECTS exactly.
 *
 * Expo generates no stable address for a published update in Expo Go, so we use a fixed one.
 * It carries the channel because Expo Go on Android finds the running app by its whole link:
 * without it, the return would open a second copy of the app and lose the sign-in.
 */
export function appRedirect(o: {
  /** What Linking.createURL("auth") gives: right in builds and with a development server. */
  created: string;
  expoGo: boolean;
  devServer: boolean;
  projectId: string | undefined;
}): string {
  if (o.expoGo && !o.devServer && o.projectId)
    return `exp://u.expo.dev/${o.projectId}/--/auth?channel-name=${EXPO_GO_CHANNEL}`;
  return o.created;
}
