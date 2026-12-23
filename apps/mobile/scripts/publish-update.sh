#!/usr/bin/env bash
# Publishes the phone app's JavaScript over the air to one channel (ADR 0009).
#
#   scripts/publish-update.sh preview      for Expo Go and the staging test build
#   scripts/publish-update.sh production   for the apps people have installed
#   DRY_RUN=1 scripts/publish-update.sh production   everything except talking to Expo
#
# The settings baked into the bundle are the ones eas.json gives the build profile of the same
# name, so an update can't point an installed app at a different server than its build did.
set -euo pipefail
cd "$(dirname "$0")/.."

channel="${1:-}"
case "$channel" in preview | production) ;; *) echo "usage: $0 preview|production" >&2; exit 2 ;; esac

# eas.json: the profile's env over the base profile's, as `extends` does for a build.
while IFS='=' read -r name value; do export "$name=$value"; done < <(
  jq -r --arg p "$channel" '(.build.base.env + (.build[$p].env // {})) | to_entries[] | "\(.key)=\(.value)"' eas.json
)
want_env=$([ "$channel" = production ] && echo production || echo staging)
if [ "${EXPO_PUBLIC_PRISM_ENV:-}" != "$want_env" ] || [ -z "${EXPO_PUBLIC_PRISM_URL:-}" ]; then
  echo "::error::eas.json gives the $channel channel '${EXPO_PUBLIC_PRISM_ENV:-}' at '${EXPO_PUBLIC_PRISM_URL:-}', not $want_env" >&2
  exit 1
fi

rm -rf dist
CI=1 npx expo export --output-dir dist --dump-sourcemap --dump-assetmap --platform android --platform ios

# The bundle itself must name the server: a setting that didn't reach the bundler would
# otherwise ship an app that quietly talks to the default one.
for platform in android ios; do
  if ! grep -rqaF --include='*.hbc' --include='*.js' "$EXPO_PUBLIC_PRISM_URL" "dist/_expo/static/js/$platform"; then
    echo "::error::The $platform bundle doesn't talk to $EXPO_PUBLIC_PRISM_URL" >&2
    exit 1
  fi
done
echo "ok: both bundles talk to $EXPO_PUBLIC_PRISM_URL ($want_env)"

runtime() { npx expo-updates runtimeversion:resolve --platform "$1" | jq -r .runtimeVersion; }
android_runtime=$(runtime android)
ios_runtime=$(runtime ios)
echo "runtime: android $android_runtime, ios $ios_runtime"

if [ -n "${DRY_RUN:-}" ]; then
  echo "dry run: nothing published"
  exit 0
fi

eas() { npx -y eas-cli@latest "$@"; }
summary="${GITHUB_STEP_SUMMARY:-/dev/stdout}"
message="$(git log -1 --format=%h): $(git log -1 --format=%s | cut -c1-60)"

eas update --channel "$channel" --platform all --skip-bundler --input-dir dist \
  --non-interactive --message "$message" --json > "${RUNNER_TEMP:-/tmp}/update.json"
jq -r '.[] | "published: \(.platform) runtime \(.runtimeVersion) group \(.group)"' "${RUNNER_TEMP:-/tmp}/update.json"

if [ "$channel" = production ]; then
  # Who gets it: only builds made from the same native code. None means the native side changed
  # (a new library, a new Expo version) and the update waits for a new build.
  # Ask with the runtime Expo gave the update, not the one worked out above: that is the one
  # an installed app compares.
  android_runtime=$(jq -r '.[] | select(.platform == "android") | .runtimeVersion' "${RUNNER_TEMP:-/tmp}/update.json")
  receivers=$(eas build:list --platform android --channel production --runtime-version "$android_runtime" \
    --status finished --limit 5 --non-interactive --json | jq length)
  {
    echo "### Phone update for installed apps"
    echo "Published \`$message\` to the production channel, for apps built with native parts \`$android_runtime\`."
    if [ "$receivers" -gt 0 ]; then
      echo "Android builds that will take it: $receivers. An installed app picks it up within two fresh starts."
    else
      echo "**No Android build can take it yet.** The app's native parts have changed since the last build:"
      echo "run Actions → Phone app (EAS) → production-apk (or production for Google Play), then install it."
    fi
  } >> "$summary"
  [ "$receivers" -gt 0 ] || echo "::warning::No installed Android build matches this update: make a new production build"
fi
