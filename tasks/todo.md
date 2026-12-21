# Staging deploy: tasks

## Task 1: Accounts database
- [x] Postgres schema: `users`, `auth_identities`, `devices`, `workspaces`, `memberships`, `sessions`, `audit_events`
- [x] Migration runner (Node, `pg`): applies `apps/api/migrations/*.sql` once each, in order, in a transaction
- [x] Local Postgres for development and tests; CI runs a Postgres 16 service
- [x] `ACCOUNTS` Hyperdrive binding; API tests reach the local database through it
Verify: API tests create and read accounts in workerd against real Postgres. Deps: none.

## Task 2: Sessions
- [x] Sign-in creates or finds the user, a device, a personal workspace and membership, and a session
- [x] `POST /v1/auth/refresh` rotates the refresh token; reuse of an older one revokes the session; 10-second grace
- [x] `POST /v1/auth/sign-out` revokes the session and clears the cookie
- [x] Access tokens list the user's workspaces from memberships
- [x] Development sign-in goes through the same code, only in development
- [x] Audit events for sign-in, refresh reuse and sign-out (ids only)
Verify: API tests for each path, including reuse detection and the grace window. Deps: 1.

## Task 3: Google sign-in
- [x] `GET /v1/auth/nonce` sets an `HttpOnly` nonce cookie and returns its hash
- [x] `POST /v1/auth/google` verifies the ID token (signature, `iss`, `aud`, `exp`, nonce) and signs in by `sub`
- [x] Auth POSTs require `X-Prism-Request: 1` and a same-origin `Origin`
Verify: API tests with tokens signed by a test key standing in for Google's. Deps: 2.

### Checkpoint A: accounts and sessions work end to end locally.

## Task 4: Web sign-in
- [x] Sign-in screen (brief A7 step 2): Google's own button (FedCM), the 18+ line under it
- [x] Session through the cookie; refresh under a Web Lock; sign-out in the sidebar
- [x] One local database per account; sign-out wipes it
- [x] Development sign-in button only in development builds
Verify: Playwright signs in (development), reloads, signs out and sees an empty app. Deps: 3.

## Task 5: Hosting
- [x] `apps/web/wrangler.jsonc`: static assets, single-page fallback
- [x] Same origin: Vite proxies `/v1` locally; staging routes `<host>/v1/*` to the API
- [x] `env.staging` for API, runner and web, with `script_name` per environment
Verify: `wrangler deploy --dry-run --env staging` for all three. Deps: 4.

## Task 6: Deploy workflow
- [x] `deploy-staging.yml`: runs on main and by hand, in a `staging` GitHub environment, one run at a time
- [x] Migrations, then runner, API, web; secrets from GitHub; Sentry releases and source maps
- [x] Smoke test after deploy: health, the page and its headers, sign-in cookies, refused cross-site and development calls
- [ ] Smoke test a signed-in socket (needs a staging test account)
- [x] Settings check covers the new settings and token permissions
- [x] Runbook: deploy, roll back, rotate secrets
Verify: a real deploy to staging and a sign-in with Google. Deps: 5, and the owner's settings.

### Checkpoint B: staging is live; owner signs in with Google. Done: https://prism-staging.jacked.dev

## Carried over
- [ ] Sign-out with changes not yet sent: say how many and ask first (today they are removed with the rest)
- [ ] Phone app: send the refresh token in the body from secure storage (step 3)
- [ ] After a restore, send devices' changes newer than the restore point back to the server (review finding 7)
