import { createRootRoute, createRoute, createRouter } from "@tanstack/react-router";
import { Shell } from "./components/shell";
import { HomeScreen } from "./routes/home";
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
  component: ThreadScreen,
});

export const router = createRouter({
  routeTree: rootRoute.addChildren([homeRoute, threadRoute]),
  defaultPreload: false,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
