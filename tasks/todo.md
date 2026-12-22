# Step 3 todo

## Task 1: Shared client core
- [x] `packages/client` holds the web's portable data layer, with its tests
- [x] The web imports it; browser-only parts stay in `apps/web`
Verify: `pnpm check`, `pnpm test`, web browser tests unchanged.

## Task 2: App sign-in handoff (server and web page)
- [x] `POST /v1/auth/app-code`: a signed-in web session plus an allowed app address and a PKCE challenge gives a 60 s single-use code
- [x] `POST /v1/auth/app-redeem`: code plus verifier creates a new device and session; the refresh token comes back in the body
- [x] `POST /v1/auth/app-refresh` and `app-sign-out` take the token in the body; a retry inside the grace period gets a fresh token
- [x] `/app-sign-in` page: sign in if needed, confirm, hand the code to the app
Verify: Worker tests for every refusal (wrong verifier, reuse, expiry, address not allowed); browser test of the page.

## Task 3: `apps/mobile` scaffold
- [x] Expo SDK 58, Router, strict TypeScript, Biome, Jest (jest-expo)
- [x] In `pnpm check` and `pnpm test`; CI runs expo-doctor and bundles both platforms
Verify: CI green.

### Checkpoint A: done. Web unchanged and green; handoff tested end to end and reviewed for security; the app type-checks, tests and bundles in CI.

## Task 4: Native database
- [x] expo-sqlite `SqlDb`, one file per account, wiped on sign-out. Android backups off; an iOS backup restored elsewhere is detected by device and started again

## Task 5: Phone session
- [x] Sign-in through the web page, SecureStore, refresh in the body, sign-out

## Task 6: Strands on the phone
- [x] Tokens from `prism-design/tokens.json`, light and dark, large text

## Task 7: Home
- [x] Thread list with row states; composer at the bottom starts a thread

## Task 8: Thread
- [x] Messages, streaming, Stop, Try again, Continue, waiting messages
- [ ] Report entry point (with the report screen, a later batch)
- [ ] Checked on a real Android phone and in Expo Go (needs task 10)

### Checkpoint B

## Task 9: Observability
- [x] Structured logs, Sentry for React Native (errors only, scrubbed as on the web), echo, first-word and start-up timings labelled ios or android
- [ ] A Sentry project for the phone app (EXPO_PUBLIC_SENTRY_DSN); until then nothing is sent

## Task 10: EAS
- [x] `eas.json` and app config (SDK 58 targets API 36 and is always edge to edge; backups off, runtime version for Expo Go)
- [x] Android preview build workflow; EAS Update for Expo Go on push to main
- [ ] First run with EXPO_TOKEN: commit the project id, list its Expo Go prefix in staging APP_REDIRECTS

### Checkpoint C: the owner runs it on both phones against staging.

## Carried over
- [ ] Before launch: phone sign-in returns through verified App Links and Universal Links (https), not the prism:// scheme another app could claim (security review)
- [ ] Staging: add our Expo project's update prefix to APP_REDIRECTS once the project has an id (task 10)
- [ ] Smoke test a signed-in socket on staging (needs a test account)
- [ ] Sign-out with changes not yet sent: say how many and ask first
- [ ] After a restore, send devices' changes newer than the restore point back to the server (review finding 7)
