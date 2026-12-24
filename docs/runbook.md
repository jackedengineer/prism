# Runbook

How to tell whether Prism is healthy, and what to do when it isn't. Step 1 has no production deployment yet; this describes what is wired in the code and what to switch on at the first deploy.

## Questions on-call will ask

| Question | Signal |
|---|---|
| Are answers finishing? | `run.finished` logs and the `run_finished` metric, by `status` and `model` |
| Is our own delay before the first word within 150 ms? | `run_first_text` metric (`ms`), and `queuedMs` on `run.started` |
| Are changes being applied, or rejected? | `sync_apply` metric by `type` and `outcome`; `sync.rejected` logs with `code` |
| Can devices connect and catch up? | `socket.opened`, `sync.caught_up`, `sync.reset` logs; `http_request` metric for the sync route |
| Is the API failing? | `http_request` metric by `route` and `status` class; `http.unhandled` logs; Sentry |

## Where things are

- **Logs:** Cloudflare dashboard → Workers → `prism-api` → Observability. Every line is JSON with `service` (`api`, `workspace`, `run`), `event`, `traceId`, and ids such as `runId` or `deviceId`. Message text, titles, drafts and credentials are never logged; a test in `packages/observability` enforces this.
- **Traces:** Workers tracing is on (`observability.traces`). Our own `traceId` follows a request through the Worker, the Workspace object and the Run object, and comes back to clients in the `traceparent` response header.
- **Metrics:** Workers Analytics Engine dataset `prism_metrics`. `blob1` is the metric name, the following blobs are `label=value` in key order, doubles are values in key order. Example, answers by outcome in the last hour:

  ```sql
  SELECT blob3 AS status, count() AS answers
  FROM prism_metrics
  WHERE blob1 = 'run_finished' AND timestamp > NOW() - INTERVAL '1' HOUR
  GROUP BY status
  ```
- **Errors:** Sentry, enabled by setting the `SENTRY_DSN` secret (`wrangler secret put SENTRY_DSN`). Every `error`-level log that carries an exception is sent, with bodies, headers, cookies, query strings and user details turned off.

## The web app

| Question | Signal |
|---|---|
| Does a sent message appear at once? | `client_timing` with `metric=echo_ms`: Enter to the message on screen. Target 50 ms |
| How long until an answer's first words, as people see it? | `client_timing` `first_text_ms`: Enter to first words on screen. Compare with the server's `run_first_text` to tell network and provider time from ours |
| Does the app start fast? | `client_timing` `app_start_ms`: navigation start to the first frame with this device's data |
| Do pages load and respond well? | `lcp_ms`, `inp_ms`, `cls` (Core Web Vitals; good is LCP under 2.5 s, INP under 200 ms, CLS under 0.1 at p75) |
| Can people sign in? | Sentry, `event` tag `web.sign_in.google_missing`: the sign-in dialog (or the phone app's sign-in page) couldn't show Google's button. `code` says why: `no_script`, `no_nonce` or `no_button`. After each deploy, the sign-in check |
| Can people see what they have left today? | Logs, `allowance.read_failed` from the web (a warning, with how long it took): the app couldn't read `GET /v1/workspaces/:id/allowance`. The route's own rate, errors and duration are under its template, as for every route. Nothing is charged or refused by this read. |
| Are people hitting errors? | Sentry, web project (`VITE_SENTRY_DSN`); `store.read_failed` and `composer.send_failed` among them |

- **Timings** come from `POST /v1/telemetry`: numbers only, at most 50 per request, sent every 30 s and when the page is hidden. A failed send is dropped, never retried. They land in `prism_metrics` as `client_timing`: `blob2` is `metric=…`, `blob3` is `platform=…` (`web`, later `ios` and `android`), `double1` is the value. p95 echo by hour:

  ```sql
  SELECT toStartOfHour(timestamp) AS hour,
         quantileExactWeighted(0.95)(double1, _sample_interval) AS p95_ms
  FROM prism_metrics
  WHERE blob1 = 'client_timing' AND blob2 = 'metric=echo_ms' AND blob3 = 'platform=web'
    AND timestamp > NOW() - INTERVAL '1' DAY
  GROUP BY hour ORDER BY hour
  ```
- **Errors** go to Sentry only when the build has `VITE_SENTRY_DSN`. Sentry loads after the first screen, signed in or not; earlier errors are held (20 at most) and sent once it has. The sign-in page loads it only when it has something to report (Google's button missing), since nobody stuck there would reach the app. No request bodies, headers, cookies, query strings or user details; console and click breadcrumbs are dropped, because either could hold what someone wrote.
- **Settings check:** Actions → Verify settings → Run workflow confirms the Cloudflare token and account, the Sentry token and organisation, and that both Sentry projects accept an event. It sends one info event to each, marked "Prism settings check", safe to resolve.

## Real answers (Claude)

| Question | Signal |
|---|---|
| Are answers failing, and why? | Metric `run_provider_error` by `kind`; log `run.provider_error` with `kind`, `status` and `code`. Never the provider's words, which can quote the question |
| Do we need to act? | The same log at `error` level, which reaches Sentry: the key was refused or is missing, the account is out of credit, or our request was wrong. Overloads, rate limits and refusals are `warn` |
| Are people being turned away? | Metric `run_refused` and log `run.refused` by reason: `no_permission`, `daily_limit`, `too_long`, `model_unavailable` |
| What are we spending? | `costMicros` on `run_finished` (millionths of a dollar). Compare with the Claude Console; ours counts stopped answers as estimates |

```sql
SELECT blob2 AS model, SUM(double1 * _sample_interval) / 1000000 AS dollars, SUM(_sample_interval) AS answers
FROM prism_metrics_staging
WHERE blob1 = 'run_finished' AND timestamp > NOW() - INTERVAL '1' DAY
GROUP BY model ORDER BY dollars DESC
```

- **Limits.** Each person can spend $1 a day (UTC), `DAILY_LIMIT_MICROS` on the API. The most an answer could cost is held when it starts, so parallel answers can't pass the limit. The Console's workspace limit is the backstop for everyone together.
- **Turn real answers off.** Remove the `ANTHROPIC_API_KEY` secret and run the deploy: the apps go back to the simulated model within one reconnect. To stop spending at once, disable the key in the Claude Console.
- **Prices, models and what the permission screen says** live in `packages/models`, with the date they were checked. When Anthropic's terms change what the screen says, change the words and `consentVersion` together: everyone is then asked again before anything more is sent.
- **Several models on one question** (ADR 0010). One message can start up to four answers; each is admitted, charged and logged as its own run, and `run.dispatched` carries `beside: true` for those asked for next to others. A person saying "it only asked one of them" is usually a refusal on the others: look for `run.refused` with the same thread in the same second (allowance, permission, or a fifth model). The set of models to ask is the synced setting `compareModels`; an empty value means one at a time.
- **Locally.** Answers are simulated unless both `.dev.vars` files say otherwise. `apps/web/e2e/claude.spec.ts` and `compare.spec.ts` run the real provider code against a stand-in, free of charge; in a question there, `[who]` makes each model say which it is and `[haiku:overloaded]` or `[opus:slow]` addresses one of them. With no company set up, `SIMULATED_MODELS=sim/echo,sim/cutoff` offers more than one simulated model.

## Follow one answer

1. Get the `traceparent` header from the client's request, or the `runId`.
2. In Workers Observability, filter `traceId = <id>` (or `runId = <id>`). In order you should see: `http.request` → `sync.applied` (`type: run.start`) → `run.dispatched` → `run.started` → `run.finished` → `run.saved`.
3. A gap tells you where it stopped:
   - No `run.dispatched`: look for `run.dispatch_failed`. The Workspace retries every 2 s on its alarm.
   - `run.started` but no `run.finished`: the Run object restarted mid-answer. Its alarm marks it `interrupted` on the next run; look for `run.interrupted_by_restart`.
   - `run.finished` but no `run.saved`: look for `run.workspace_unreachable`. The Run object retries every 5 s until the Workspace accepts it.

## Housekeeping and expiry

- Each workspace runs housekeeping once a day on its alarm: changes and Recovered messages older than 30 days are removed. Look for `workspace.housekept` (`ops`, `recovered` counts). Devices further behind than that get a fresh copy (`sync.reset`, reason `too_far_behind`).
- A finished answer's stream is kept for an hour after it is saved in the workspace, then deleted, leaving a marker so it can't run again. Deleting a thread deletes its streams at once and marks unfinished answers `stopped` (`run.purge_failed` if the delete call failed; the answer is still marked stopped).
- A socket whose token has expired gets no more changes; it is closed with code 4401 on its next message or the next change for it (`socket.token_expired`). The app reconnects with a fresh token (`sync.token_expired` on the device).
- A stop or delete that lands while an answer is being handed to its Run object shows as `run.cancelled_after_dispatch`.
- A change that fails for an unexpected reason is rejected on its own with code `internal` and logged as `sync.apply_failed` (error level, reaches Sentry). The rest of the batch still applies.

## Reports

Someone reported an answer. Sentry emails about each one ("An answer was reported"), with its id and reason. The words are only in the accounts database. In the Neon console, open the SQL editor on the environment's database:

```sql
-- Open reports, oldest first
SELECT id, created_at, reason, note, model, question, answer FROM content_reports
WHERE closed_at IS NULL ORDER BY created_at;

-- Close one, saying what was decided
UPDATE content_reports SET closed_at = now(), outcome = 'fine: wrong but harmless' WHERE id = '…';
```

Look at new ones every day. "Dangerous or illegal" and "Sexual" come first. If an answer should never have been given, add the case to the instructions in `apps/api/src/run/anthropic.ts` with a test. Anything sexual about a child must be reported to the authorities: don't copy it anywhere, and get legal advice the same day.

**Block an account** that keeps trying to get such answers. It can still read and delete what it has. It takes hold within 15 minutes, when its token is renewed.

```sql
UPDATE users SET blocked_at = now() WHERE id = (SELECT user_id FROM content_reports WHERE id = '…');
UPDATE users SET blocked_at = NULL WHERE id = '…';   -- undo
```

## Deleted accounts

`account.deleted` is logged when someone deletes their account and `account.purged` when the last of it is erased, normally in the same second. An hourly job (`job.deletions_finished`) finishes any that were cut off.

- **`account.purge_failed` in Sentry:** the job will try again within the hour. If `waitingHours` passes 20, act: the privacy policy says one day. The error says which call failed.
- **Someone emails asking for deletion:** they must write from the address they sign in with. Find the account, then have the job do the rest within the hour:

```sql
SELECT u.id FROM users u JOIN auth_identities i ON i.user_id = u.id WHERE i.email = '…';
-- then, for that id, in one go:
BEGIN;
UPDATE users SET deleted_at = now() WHERE id = '…' AND deleted_at IS NULL;
DELETE FROM auth_identities WHERE user_id = '…';
DELETE FROM app_codes WHERE user_id = '…';
DELETE FROM content_reports WHERE user_id = '…';
UPDATE sessions SET revoked_at = COALESCE(revoked_at, now()), revoked_reason = 'account_deleted', next_token_enc = NULL WHERE user_id = '…';
COMMIT;
```

A deletion made this way doesn't carry over a block or the day's spending (`former_identities`), so someone blocked could come back. Ask a blocked person to use the page instead, if they can sign in.

**Restore.** The restored database doesn't know about deletions made since the backup. Repeat them the same day, with the block above, using the ids in the `account.deleted` log lines. Their threads are already erased: that marker is in the workspace, not in this database. Anyone who opens the app before you get to them is deleted again on their first request, by the app itself. Log lines last 7 days, so don't restore a backup older than that without finding the ids another way.

## Alerts

Symptom-based, two severities. Set up at the first deploy (Cloudflare notifications on Analytics Engine queries, and Sentry alert rules).

| Alert | Severity | Condition | First check |
|---|---|---|---|
| Answers interrupted | Page | `run_finished` with status `interrupted` or `failed` above 1% of answers for 10 min | Group `run.finished` by `model`. One model: provider trouble. All models: our deploy, see "Follow one answer" |
| API errors | Page | `http_request` 5xx above 1% for 5 min | `http.unhandled` logs and Sentry, grouped by `route` |
| Slow first word | Ticket | p95 `run_first_text` minus provider time above 150 ms for 1 h | `queuedMs` on `run.started`: high means dispatch is slow |
| Sync rejections | Ticket | `sync_apply` non-`ok` outcomes above 2% for 1 h | Group `sync.rejected` by `code` and `type`. A jump after an app release suggests a client bug |
| Resets | Ticket | `sync.reset` more than 20 per hour | `reason`: `new_device` and `too_far_behind` are normal (a new sign-in, or a device offline longer than the 30-day history); `restored` is expected after a restore; `unknown_position` means a client claims a position the server never had |
| Slow echo | Ticket | p95 `echo_ms` on web above 100 ms for 1 h | Did a release change the send path? Compare `app_start_ms` and INP: a slow device mix moves all three |
| Slow first words for people | Ticket | p95 `first_text_ms` above 2 s for 1 h while `run_first_text` is normal | The gap is network or the client: check by region in Cloudflare analytics, then the stream (`/v1/runs/:id/events`) error rate |
| Web vitals | Ticket | p75 LCP above 2.5 s, INP above 200 ms or CLS above 0.1 for a day | Bundle size (`pnpm -F @prism/web build` prints first-load JS against its 250 KB budget), then fonts and the first screen |
| Web errors | Page | A new Sentry issue in the web project seen by more than 20 sessions in 30 min | Group by `event` tag; `store.read_failed` points at the browser database, `composer.send_failed` at saving |
| Nobody can sign in | Page | A Sentry issue with `event` `web.sign_in.google_missing` seen by more than 5 sessions in 30 min | `code`: `no_button` for everyone is our page or the address list, see Deploys, "Google sign-in didn't load"; `no_nonce` is our API (`/v1/auth/nonce`); `no_script` alone is usually people's blockers. Run the sign-in check against the host |
| Cross-workspace access | Page | Any `forbidden` from `sync.rejected` or a token for one workspace used on another | Treat as a security incident |

## Local development

```sh
cp apps/api/.dev.vars.example apps/api/.dev.vars   # then set AUTH_SECRET
pnpm -F @prism/api dev                              # http://localhost:8787
curl -X POST localhost:8787/dev/token               # a token, user, device and workspace
pnpm -F @prism/testing test:e2e                     # end-to-end against wrangler dev
```

Simulated models: `sim/echo` answers normally; `sim/fail-early`, `sim/cutoff` and `sim/stall` fail in the ways the architecture plans for.

## Deploys

Two environments, set up the same way. The text below names staging; production has `-production` where staging has `-staging`.

| | Staging | Production |
|---|---|---|
| Address | `STAGING_HOST` | `prism.jacked.dev`, or the variable `PRODUCTION_HOST` |
| Deployed | after CI passes on `main` | by hand: **Actions → Deploy production → Run workflow**, only a commit that passed CI and is on staging |
| Accounts database | the one in `STAGING_DATABASE_URL` | `prism_production` on the same Neon server, with the same login. The first deploy creates it |
| Session secret | `STAGING_AUTH_SECRET` | made on the first deploy and kept only in Cloudflare |
| Metrics dataset | `prism_metrics_staging` | `prism_metrics` |
| Phone app | Expo Go and the `preview` build | the `production` and `production-apk` builds |
| Phone updates | `preview` channel, after CI passes on `main` | `production` channel, with each production deploy |
| Expo Go can sign in | yes | no: its address isn't in `APP_REDIRECTS` |

The databases are separate because each environment's hourly job finishes the deletions it finds in its own database, against its own workspaces. In one shared database, staging would mark production's deletions as done without erasing anything. They do share one Neon server: resetting its password means deploying both.

The Google sign-in client needs both addresses under "Authorized JavaScript origins".

One hostname (`STAGING_HOST`, for example `staging.example.com`) serves everything: the web app is the `prism-web-staging` Worker on a Custom Domain, and routes send `/v1/*` and `/health` to `prism-api-staging`. Answers run in `prism-runner-staging`, which has no public address. None of the three is on `workers.dev`. Accounts live in the Neon database behind the Hyperdrive config `prism-accounts-staging` (caching off). Logs, traces and metrics are as above, under the `-staging` Worker names and the `prism_metrics_staging` dataset. Errors go to Sentry with environment `staging`, under the releases `prism-api@<commit>`, `prism-runner@<commit>` and `prism-web@<commit>`.

### Settings (GitHub → Settings → Secrets and variables → Actions)

| Name | Kind | What |
|---|---|---|
| `STAGING_HOST` | Variable | Bare hostname on a zone in your Cloudflare account |
| `GOOGLE_CLIENT_ID_WEB` | Variable | Web OAuth client; its JavaScript origins include `https://<STAGING_HOST>` |
| `STAGING_DATABASE_URL` | Secret | Neon's **direct** connection string (not the `-pooler` host) for the staging role |
| `STAGING_AUTH_SECRET` | Secret | `openssl rand -base64 32`; signs access tokens |
| `SENTRY_PROJECT_API`, `SENTRY_PROJECT_WEB` | Variable | The two Sentry projects' slugs (from their URLs); used to upload source maps. Without them deploys still work, with a warning |
| `ANTHROPIC_API_KEY` | Secret | Claude Console → API keys, in a workspace of its own with a monthly spend limit. Goes to the runner only. Without it staging gives simulated answers |
| `CLOUDFLARE_API_TOKEN` | Secret | "Edit Cloudflare Workers", plus Account → Hyperdrive → Edit and, for the staging zone, Zone → DNS → Edit |

Run **Actions → Verify settings** after changing any of them; it checks each one without printing it. It also asks each Claude model one tiny question through the app's own code, about a cent in all.

### Deploy

Automatic after CI passes on `main`; by hand with **Actions → Deploy staging → Run workflow** (any branch). Order: Hyperdrive config, database migrations, API, runner, web, smoke test (`scripts/smoke.sh <host>`), the sign-in check (`node apps/web/scripts/sign-in-check.mjs <host>`; you can run both yourself), then releases, source maps and the deploy go to Sentry. A Sentry failure only warns: the deploy is already live. One deploy runs at a time; a re-run is safe.

**"Google sign-in didn't load".** The page reports it to Sentry (`event` tag `web.sign_in.google_missing`), from `/` and from the phone app's sign-in page. Run the sign-in check against the host: it prints what Google said.

- *On an iPhone or iPad, Google shows "Error 400: redirect_uri_mismatch"*: there the page goes to Google's own sign-in page and returns to `https://<host>/google-return` (ADR 0008). Add that exact address to the web client's Authorized redirect URIs, once per host. If Google answers our page with an error instead, the page reports `web.sign_in.google_return_failed` to Sentry and says so in the sign-in dialog.
- *"The given origin is not allowed"*: a new address. Add `https://<host>` to the web client's Authorized JavaScript origins (Google Cloud → APIs & Services → Credentials). Google can take a few minutes to notice the change.
- *Nothing from Google, and the check fails for everyone*: the page is hiding Google's frame. Browsers pause a hidden frame from another site, Google's script then never hears that its button is ready, and the button never arrives. Only Google's stand-in may be hidden (`sign-in.tsx`, and `.google-button` in the styles). This happened on 22 December 2026: the page hid everything Google drew until it had a button's size. Every test passed, because Playwright's headless shell doesn't pause hidden frames, and nobody could sign in on the web. The sign-in check runs full Chromium for that reason.
- *The check passes but one person sees it*: an ad or privacy blocker on their side is blocking `accounts.google.com`.

Migrations must be additive (add tables and columns; drop them only in a later release, after no deployed version uses them), because the old version keeps serving while the new one deploys, and a rollback does not undo a migration.

### Roll back

A bad deploy of the code: roll each Worker back to its previous version, newest part first.

```sh
cd apps/web    && npx wrangler rollback --env staging   # the web app
cd apps/api    && npx wrangler rollback --env staging   # the API
cd apps/runner && npx wrangler rollback --env staging   # the runner, only if it changed
```

Each asks which version (the deploy tags versions with the commit). Then fix forward on `main`. A bad migration is fixed with a new migration, never by editing an applied one.

### Rotate a secret

- **`STAGING_AUTH_SECRET`:** set the new value in GitHub and run the deploy. Every access token becomes invalid; apps refresh with their session cookie, so nobody is signed out. To sign everyone out as well, revoke sessions: `UPDATE sessions SET revoked_at = now(), revoked_reason = 'sign_out' WHERE revoked_at IS NULL;`
- **Production's session secret:** `cd apps/api && openssl rand -base64 32 | npx wrangler secret put AUTH_SECRET --env production`. Same effect as above.
- **Database password:** reset it in Neon, update `STAGING_DATABASE_URL`, run the deploy (it updates the Hyperdrive config before anything else).
- **`ANTHROPIC_API_KEY`:** create the new key, update GitHub, run Verify settings, run the deploy, then delete the old key. If a key has leaked, delete it first: answers fail with "couldn't answer" until the deploy.
- **Cloudflare or Sentry token:** create the new one, update GitHub, run Verify settings, then delete the old one.

### First deploy, to check by hand

- The runner and API bind each other's Durable Objects, which Cloudflare refuses while one doesn't exist. On a first deploy the workflow creates the runner without that link, deploys the API, then deploys the full runner (`scripts/runner-bootstrap-config.mjs`).
- Confirm a forced server error in Sentry shows source lines, not the bundled `index.js`. If it doesn't, the Workers source map upload needs a different `--url-prefix`.

## Phone app (EAS)

**Where it runs.** `.github/workflows/mobile-eas.yml`, after CI passes on main, publishes an over-the-air update to the `preview` channel. Those updates and the `preview` build point at staging. `Deploy production` publishes the same for the `production` channel, which production builds open (ADR 0009). Both use `apps/mobile/scripts/publish-update.sh <channel>`; `DRY_RUN=1` runs it without publishing. Run it by hand and pick a build to make an Android app; a new build is needed when native modules, permissions or app config change, and for every production release.

| Build | Talks to | For |
|---|---|---|
| `preview` | staging | An APK for testing the next version |
| `production-apk` | production | An APK to install straight on a phone |
| `production` | production | The bundle to upload to Google Play |

A production build takes an update only if both were made from the same native code (libraries, app config, icons): the update's runtime is a hash of those. The deploy's summary says how many Android builds will take it. **"No Android build can take it yet"** means the native side changed since the last build: make a new `production-apk` or `production` build and install or release it; until then installed apps keep the last update they took. An installed app shows an update within two fresh starts (one downloads it, the next uses it). Builds from before 23 December 2026 take no updates. All three use the same app ID, so installing one replaces another; the app then signs out, because its sign-in belongs to the other server. Google signs the Play version with its own key, so remove an APK before installing from Play.

**Settings.** `EXPO_TOKEN` (secret, from expo.dev → Account settings → Access tokens). `EXPO_PUBLIC_SENTRY_DSN` (variable, a Sentry project for React Native); without it the app sends no errors.

**Opening it.** iPhone: Expo Go, with the link in the workflow's summary, `exp://u.expo.dev/ce9eb44d-e911-4bac-adc7-b4ca66fd7099?channel-name=preview` (Android works too). Don't use the QR code on expo.dev: it opens a different link, and sign-in on Android returns to this one. Android: install the APK from expo.dev → prism → Builds, which then takes updates from the `preview` channel.

**Sign-in from Expo Go.** The server hands codes only to listed addresses (`APP_REDIRECTS`). Staging lists our Expo project's preview channel, exactly as `apps/mobile/src/auth/redirect.ts` sends it; builds use `prism://auth`. If sign-in says "This link didn't come from the Prism app", the address the app sent isn't listed: compare it with `APP_REDIRECTS` in `apps/api/wrangler.jsonc`.

**Roll back an update.** expo.dev → prism → Updates → the previous group on that channel → Republish, or `eas update:republish --group <id>`. For production, also consider whether the servers need rolling back: the update was published with them.

**An installed app didn't update.** In order: the deploy's `Phone update for installed apps` job passed; its summary counts at least one build; the app was fully closed and opened twice; the installed build is one made after 23 December 2026 (expo.dev → Builds shows each build's runtime version, which must equal the update's). If a build's runtime differs from what the deploy published for the same native code, run **Actions → Phone app (EAS)** with the build's id in `compare_build`: it prints each input that differs.
