// Metro in the pnpm workspace. Expo finds the workspace root and watches it by itself. The
// shared packages export TypeScript source, and may resolve their own copy of React (from a
// dev dependency or an installed peer); the app must have exactly one, so React and React
// Native always resolve from this app.
const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
const single = new Set(["react", "react-native"]);
const fromApp = path.join(__dirname, "package.json");

const resolve = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const root = moduleName.split("/")[0];
  const ctx = single.has(root) ? { ...context, originModulePath: fromApp } : context;
  return (resolve ?? ctx.resolveRequest)(ctx, moduleName, platform);
};

module.exports = config;
