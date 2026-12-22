// Jest resolves modules the way the app's preset does, with one addition: Reanimated and
// Worklets load their JavaScript implementations (they have no native side under Jest), as
// their own resolver arranges. Both are chained here because a Jest config has one resolver.
const path = require("node:path");

const reanimated = require("react-native-reanimated/jest/resolver");
const reactNative = require(
  require.resolve("@react-native/jest-preset/jest/resolver", {
    paths: [path.dirname(require.resolve("jest-expo/package.json"))],
  }),
);

/** @type {import('jest-resolve').SyncResolver} */
module.exports = (request, options) =>
  reanimated(request, {
    ...options,
    defaultResolver: (req, opts) =>
      reactNative(req, { ...opts, defaultResolver: options.defaultResolver }),
  });
