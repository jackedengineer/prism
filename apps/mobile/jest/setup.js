// Runs before each test file: Gesture Handler's native module, Reanimated's matchers, and the
// two things neither package has under Jest.

// Gesture Handler asks Worklets for the UI runtime as it loads; under Jest there is none.
jest.mock("react-native-worklets", () => ({
  ...jest.requireActual("react-native-worklets"),
  getUIRuntimeHolder: () => ({}),
}));

require("react-native-gesture-handler/jestSetup");
require("react-native-reanimated").setUpTests();

// The keyboard's height comes from the UI thread on a phone. Under Jest there is no keyboard.
jest.mock("../src/tray/keyboard", () => ({
  useKeyboardHeight: () => require("react-native-reanimated").useSharedValue(0),
}));

// No haptic motor either: tests ask whether one was requested.
jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  performAndroidHapticsAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: "light" },
  AndroidHaptics: { Virtual_Key: "virtual-key" },
}));
