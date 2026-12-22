import { useEffect } from "react";

/**
 * expo-router for tests that draw a whole screen: `router` records where the screen asked to
 * go, and a screen under test is always the one in front.
 */
export function routerMock() {
  return {
    router: { push: jest.fn(), back: jest.fn() },
    useFocusEffect: (effect: () => undefined | (() => void)) => useEffect(effect, [effect]),
  };
}
