// What counts as "the app's native parts" for over-the-air updates (ADR 0009): Expo's default
// list of things to leave out, plus two. The scripts in package.json are developer commands,
// not build hooks, and .gitignore changes nothing that is built, so editing either must not
// cut installed apps off from updates.
/** @type {import('@expo/fingerprint').Config} */
module.exports = {
  sourceSkips: [
    // Expo's "balanced" preset, spelled out because naming any replaces all of them.
    "PackageJsonAndroidAndIosScriptsIfNotContainRun",
    "ExpoConfigVersions",
    "ExpoConfigRuntimeVersionIfString",
    "EasJson",
    "Easignore",
    "AutolinkingConfigPaths",
    // Ours.
    "PackageJsonScriptsAll",
    "GitIgnore",
  ],
};
