# Step 3: the phone app

Source: `docs/02-architecture.md` (D1, D7, "Life on a phone", phases 0–1), `docs/03-design-brief.md` (sections 6–14), `docs/04-store-rules.md`, `prism-design/` (Strands, chosen).

## Goal

A phone app that does what the web chat does today, on the same account: sign in with Google, see the same threads, write offline, stream answers, stop, retry, continue. Android runs as an EAS cloud build on the owner's phone. iPhone runs in Expo Go until there is an Apple developer account.

Done when the owner signs in on both phones against staging, sends a message on the phone and sees it on the web (and back), and the Android build passes the Phase 0 store rules (API 36, 16 KB pages, edge to edge).

Not in this step: notifications, the native background sender, share-in, the 300-message scroll proof on the slow Android phone (step 3b, needs a development build with native modules), consent screens, compare, search.

## Decisions

- **Expo SDK 58, Expo Router, React Native's New Architecture.** Expo Go in the stores runs only the newest SDK, and the owner tests iPhone through Expo Go. Every native module must be one Expo Go includes until step 3b.
- **One shared client core, `packages/client`.** The web's data layer (workspace reads, actions, waiting messages, streams, timings, telemetry, rejections) moves there unchanged, with the browser parts (sign-in storage, the database worker, location) left in each app. Architecture D7: share everything below the interface, nothing above it.
- **The phone's database is expo-sqlite**, one file per account, behind the same `SqlDb` interface the sync engine already uses. Asynchronous calls only (architecture D1). Left out of iCloud and Google backups.
- **Sign-in on the phone goes through the web.** Google's native sign-in needs a custom build, so it can't run in Expo Go. The app opens `https://<host>/app-sign-in` in the system's sign-in browser with a PKCE challenge. The page signs in with Google (or reuses the web session), asks "Sign in to Prism on this phone?", and hands a 60-second one-time code to the app's address. The app redeems it with its verifier for a session of its own. The same flow serves Apple and email later.
  - App addresses are an allowlist per environment: `prism://` everywhere; `exp://` only in staging and development, for Expo Go. Production moves to verified App Links and Universal Links before launch.
- **The phone keeps its refresh token in SecureStore**, readable only on this device after first unlock, and sends it in the request body. The cookie stays web-only.
- **Screens are native**, built from the Strands tokens in `prism-design/tokens.json`, with platform controls (expo-router stacks and sheets, `@expo/ui` where it has an equivalent). Lists use FlashList.
- **EAS from GitHub Actions.** Android preview builds (APK) on demand; EAS Update publishes the JavaScript for Expo Go on each push to main. Needs `EXPO_TOKEN`.

## Tasks

1. Shared client core: move the portable data layer into `packages/client`; the web uses it; nothing changes for users.
2. Server: app sign-in handoff (start page, one-time code, redeem with PKCE), and refresh with the token in the body.
3. `apps/mobile` scaffold: Expo SDK 58, Router, strict TypeScript, Biome, Jest; in `pnpm check`, `pnpm test` and CI; expo-doctor clean.
4. Native database: expo-sqlite `SqlDb`, one file per account, wiped on sign-out, out of backups.
5. Phone session: sign-in through the web page, SecureStore, refresh, sign-out.
6. Strands on the phone: tokens, type, light and dark, large text.
7. Home: thread list with row states, composer at the bottom that starts a thread.
8. Thread: messages, streaming answer, Stop, Try again, Continue, waiting messages, report entry point.
9. Observability: structured logs, Sentry for React Native, the same six timings as the web.
10. EAS: `eas.json`, app config (API 36, edge to edge, backups off), Android preview build workflow, EAS Update for Expo Go.

### Checkpoint A (after 1–3): web unchanged and green; the server handoff is tested end to end; the empty app type-checks and tests in CI.
### Checkpoint B (after 4–8): the app works against local wrangler dev in an Android emulator-free way (Jest plus a scripted run), and against staging.
### Checkpoint C (after 9–10): the owner runs it on both phones against staging.

## Risks

| Risk | Impact | Mitigation |
|---|---|---|
| A library we need isn't in Expo Go | High | Check each against Expo Go before use; anything else waits for step 3b's development build |
| Handoff code stolen through a lookalike `exp://` address | High | `exp://` only outside production; a confirm step on the page; codes are single-use, 60 s, bound to the PKCE verifier |
| pnpm and Metro disagree in the monorepo | Medium | SDK 58 supports isolated installs; keep `node-linker` as is and pin the Metro config |
| No device here to run the app | Medium | Logic in tested shared code; screens covered by Jest component tests; the owner checks on device at Checkpoint C |

## Open questions

- `EXPO_TOKEN` (expo.dev → Account settings → Access tokens), saved as a GitHub secret. Needed from task 10.
- App identifiers: `dev.jacked.prism` for Android and iOS unless you prefer another. Fixed once published to a store.
