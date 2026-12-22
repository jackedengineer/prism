import { Redirect } from "expo-router";
import * as WebBrowser from "expo-web-browser";

// The sign-in page returns to prism://auth. The auth session takes the code itself; if the
// system opens the app at that address instead (some Android browsers), finish here and go Home.
WebBrowser.maybeCompleteAuthSession();

export default function AuthReturn() {
  return <Redirect href="/" />;
}
