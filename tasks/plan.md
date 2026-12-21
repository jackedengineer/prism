# Implementation plan: Staging deploy

Source spec: `docs/02-architecture.md` (D3, D5, §7 Postgres, §17 security), `docs/04-store-rules.md` (accounts), ADR 0001. Steps 1 and 2 are archived in `tasks/archive/`.

## Overview

A staging copy of Prism that real people can sign in to with Google, on the owner's domain, deployed from GitHub Actions. Answers are still simulated. Accounts live in Neon Postgres through Hyperdrive; workspace data stays in Durable Objects.

## Decisions (owner, 21 Dec)

| Decision | Why |
|---|---|
| Google sign-in only for staging | Apple needs the paid Apple account; email codes need a sender. Both are added before the store test (store rules: Apple 4.8) |
| Neon Postgres through Hyperdrive for accounts | Architecture D5. Hyperdrive uses Neon's direct (unpooled) connection string with a dedicated role |
| Staging on the owner's Cloudflare domain | Same-origin hosting below, and a stable address for the Google client |

## Technical decisions

| Decision | Why |
|---|---|
| Web and API on one hostname: the web Worker serves static assets on a Custom Domain; a route `<host>/v1/*` sends API calls to the API Worker (a route beats a Custom Domain on the same hostname) | No CORS, and the session cookie can be `__Host-`, `SameSite=Strict`. Local development mirrors it with a Vite proxy |
| Short access token (15 min JWT, as now) plus a rotating refresh token | The refresh token is 32 random bytes; only its SHA-256 is stored. Reuse of an old one revokes the session. A 10-second grace covers two tabs refreshing at once; tabs also take a Web Lock around refresh |
| Web keeps the refresh token in an `HttpOnly` cookie; the phone app (step 3) will send it in the body from secure storage | Script on the page can't read it |
| Google ID token verified server-side with `jose` against Google's JWKS: `iss`, `aud` (our client IDs), `exp`, and a `nonce` bound to an `HttpOnly` cookie | Binds the token to the browser that asked, so a leaked ID token can't be replayed. Only `sub` identifies the user |
| Auth POSTs need `X-Prism-Request: 1` and a same-origin `Origin` | Defence against cross-site requests beyond `SameSite` |
| Development sign-in creates real account rows through the same code (provider `dev`), and only exists when `ENVIRONMENT=development` | Local runs and end-to-end tests exercise the real session code |
| `pg` (node-postgres), a client per request through Hyperdrive; SQL migrations run from CI with a small runner before deploy | Cloudflare's recommended driver. Tests run against a real local Postgres (CI service container) |
| Wrangler `env.staging` in each Worker; deployed names `prism-*-staging`, with `script_name` set per environment | Durable Object bindings aren't inherited by environments |
| Signing out wipes the browser's copy of the workspace; each account has its own local database file | A shared computer never shows the last person's threads |

## Task list

See `tasks/todo.md`.

1. Accounts database: schema, migrations, local Postgres for development and tests
2. Sessions: refresh tokens with rotation, sign-out, development sign-in on the real path
3. Google sign-in on the server
4. Web: sign-in screen, session through the cookie, sign-out, one local database per account
5. Hosting: web Worker with static assets, same-origin routing, staging environments
6. Deploy workflow: migrations, deploy runner, API and web, secrets, source maps, smoke test

Checkpoints after tasks 3 and 6.

## Risks

| Risk | Impact | Mitigation |
|---|---|---|
| The Cloudflare token lacks Hyperdrive or zone permissions | Deploy fails | Settings check tests each permission before the first deploy |
| Refresh races between tabs revoke a session | People signed out at random | Web Lock around refresh, plus a 10-second grace on the previous token; tested with two tabs |
| Neon cold starts on the free plan | First sign-in of the day is slow | Measured in the smoke test; acceptable for staging |
| Migrations run against the wrong database | Data loss | Each environment's URL is its own secret in its own GitHub environment; migrations only add |

## Open questions

- The domain name for staging (owner said there is one on Cloudflare).
- Terms and privacy pages: the sign-in line names them, but they don't exist yet. Staging shows the line without links.
