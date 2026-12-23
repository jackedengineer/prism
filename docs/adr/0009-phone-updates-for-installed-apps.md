# ADR 0009: Over-the-air updates for installed apps

Status: accepted, 23 December 2026. Replaces the runbook's rule that production builds take no updates.

## Context

The phone app's JavaScript can be replaced over the air; its native code (libraries, permissions, the Expo version) only by installing a new build. Until now updates went to one channel, `preview`, which Expo Go and the staging test build open. Nothing was published for production builds, on purpose: an update written for newer native code can stop an installed app from starting, and the only rule we had for matching them, one runtime per Expo version, doesn't notice a new native library.

The cost showed on 23 December: the owner's installed Android app was still the design from before the Tray redesign, 22 phone changes behind, while Expo Go and the web had moved on.

## Decisions

1. **Production is deployed with its phone update.** `Deploy production` publishes the same commit's phone app to the `production` channel, after the servers, so an installed app never runs code that needs a server not yet there. It is still by hand and still only a commit that passed CI and runs on staging.
2. **A production update reaches only builds made from the same native code.** Production builds and updates use Expo's `fingerprint` runtime version: a hash of the app's native parts (native libraries and their versions, the app config that reaches native code, icons and splash). Change any of them and updates for the new hash are ignored by older installs, which keep working on the last update they took. `apps/mobile/app.config.ts` chooses the rule; the `production` profile in `eas.json` turns it on for builds, and the publish script for updates.
3. **Expo Go keeps the old rule.** Expo Go opens only updates whose runtime is its Expo version, so the `preview` channel stays on `sdkVersion`. One config with a switch, not two apps.
4. **The hash leaves out what isn't built.** `apps/mobile/fingerprint.config.js` is Expo's default list plus the scripts in `package.json` (developer commands, no build hooks) and `.gitignore`. Without that, renaming a script would cut every installed app off until a new build was installed.
5. **One script publishes, for both channels**: `apps/mobile/scripts/publish-update.sh`. It takes the settings from the build profile of the same name in `eas.json`, bundles, and refuses to publish unless the bundle itself names that profile's server. An update can't point an installed app at staging because a setting was missing in one workflow. CI runs it for production up to, not including, publishing.
6. **The deploy says who got it.** After publishing, the run lists how many finished Android builds share the update's hash. None means the native side changed: the summary says to make a new build, and the run warns. The update is still published, and is what that build's installs will open first.

## Consequences

- Each production deploy now also changes what installed apps run, within two fresh starts of the app (one to download, one to use it). A bad update is rolled back by republishing the previous one (runbook).
- Builds made before this decision (22 and 23 December) use the old rule and take nothing from the production channel. They need replacing once.
- A native change needs a new build before anyone sees the JavaScript that depends on it. For Google Play that is a new release; the deploy's summary is the reminder.
- The hash is computed twice, on Expo's build machine and in our deploy, and they must agree. The first build made this way didn't: with no `platforms` in `app.json`, Expo worked the list out from the packages it could find, saw "web" only when started through the package manager's wrapper, and the list is part of the hash. `app.json` now names the platforms, a test keeps it so, and the receivers count shows agreement on every deploy. To see what differs for a build, run **Phone app (EAS)** with its id in `compare_build`.
- iPhone has no production build yet. Updates are published for it too, with its own hash, and wait for the first build.
