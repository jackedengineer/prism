import { createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { useGuest } from "./components/guest";
import { Shell } from "./components/shell";
import { HomeScreen } from "./routes/home";
import { SettingsScreen } from "./routes/settings";
import { SignInToOpen } from "./routes/sign-in-to-open";
import { ThreadScreen } from "./routes/thread";

const rootRoute = createRootRoute({ component: Shell });

const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: HomeScreen,
});

export const threadRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/t/$threadId",
  // A thread belongs to an account: a link to one, opened signed out, asks to sign in.
  component: function Thread() {
    return useGuest() ? <SignInToOpen /> : <ThreadScreen />;
  },
});

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/settings",
  component: SettingsScreen,
});

export const router = createRouter({
  routeTree: rootRoute.addChildren([homeRoute, threadRoute, settingsRoute]),
  defaultPreload: false,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
