# Step 2: web chat

## Task 1: Web app foundation (`apps/web`, `packages/tokens`)
- [x] Vite + React 19 + TypeScript strict; TanStack Router with `/` and `/t/$threadId`
- [x] Tailwind 4 reading colours, type and spacing from `packages/tokens` (light and dark)
- [x] `pnpm -F @prism/web build` produces the app; a budget script fails above 250 KB compressed first-load JavaScript
- [x] CI builds the web app and runs the budget check
Verify: `pnpm check`, `pnpm test`, build + budget. Deps: none.

## Task 2: Browser database (`packages/db-web`)
- [x] Worker runs SQLite on `opfs-sahpool` with `preserveOnInitFailure`, opened only while holding a Web Lock; retries with backoff
- [x] Implements the `SqlDb` interface from `packages/sync` (all, run, transaction, scratch)
- [x] Second tab becomes a follower and sends its calls to the leader; when the leader closes, a follower takes over and resends unconfirmed calls
- [x] Falls back to an in-memory database when OPFS is unavailable, and reports which one it is using
Verify: Vitest browser tests on Chromium, including leader handover mid-write. Deps: 1.

### Checkpoint A: tasks 1–2 pass check and test; CI green.

## Task 3: Session and sync
- [ ] Dev sign-in stores a token, device id and workspace id; a fresh token is fetched before expiry and on `unauthorized` (written; needs a test for refresh before expiry)
- [x] One `SyncClient` per leader tab over the WebSocket transport; followers see changes through the shared database
- [x] `useQuery(sql, params)` hook re-runs on local change and returns stable results
- [x] Sync status (live, catching up, offline, waiting to send) is always visible
Verify: component tests with a fake transport; e2e in task 8. Deps: 2.

## Task 4: Home and sidebar (brief A1, web)
- [x] Sidebar lists threads by last activity, virtualised; rows show answering, unread, failed, draft and waiting states
- [x] Main area on `/` shows the composer ready and up to three recent threads
- [x] Sending from `/` creates the thread and its first message in one step and moves to `/t/$threadId`
- [ ] Sidebar can be hidden; the app is complete without it; below 760 px it becomes a separate screen
Verify: component tests; manual check at 1440, 1024, 760 and 320 px. Deps: 3.

## Task 5: Thread (brief A2, A3)
- [x] Shows the thread's main path (head back to root); your messages lighter than answers; answers on the page at 65–75 characters a line
- [ ] Enter sends, Shift+Enter adds a line; the composer grows to 40% of the height then scrolls
- [x] Sending starts an answer with a simulated model; text streams from the Run object and resumes after reload from the last offset
- [ ] Stop replaces Send while answering; works from either tab
- [ ] The page never scrolls by itself; a button jumps to the latest text
- [x] Footer: model · reason · cost; copy confirms in place
- [x] Markdown: finished blocks frozen, last block re-parsed at most once per frame; code blocks scroll sideways and copy in one click
Verify: component tests for markdown and composer; e2e in task 8. Deps: 4.

### Checkpoint B: a full conversation works in the browser against `wrangler dev`.

## Task 6: States (brief §9, §16, §18)
- [x] Offline: messages marked waiting, not sent; they send on reconnect; after 10 minutes "Still want to send this?" (offered only for messages never put on the wire; "Don't send" returns the text to the message box)
- [x] Failed, stopped and interrupted answers say what happened and offer retry
- [ ] "Continue" for an answer that stopped early (needs the answer service to continue from partial text)
- [x] A rejected change shows above the page until dismissed, with its text available to copy
- [x] Empty Home: one sentence and three example tasks
Verify: component tests per state. Deps: 5.

## Task 7: Keyboard and accessibility (brief §13, §15)
- [x] `⌘⇧O` new thread, `⌘B` sidebar, `Esc` in the documented order, `⌘.` stop, `J`/`K` between messages, `C` copy
- [x] Visible designed focus everywhere; works at 200% zoom and 320 px
- [x] Streaming answers announced politely, not word by word
- [x] axe finds no violations on Home and Thread in both themes
Verify: Playwright keyboard tests and axe. Deps: 5.

## Task 8: Telemetry and end to end
- [x] `POST /v1/telemetry` accepts allowlisted timings (echo, first word, app start, web vitals) and writes them to Analytics Engine; rejects anything else
- [ ] Screens report echo, first word, app start and web vitals through the reporter (built and tested; not wired in yet)
- [ ] Web errors go to Sentry when a DSN is set, with no message text
- [x] Playwright against `wrangler dev`: echo under 50 ms; answer streams; reload resumes; two tabs stay in sync and survive closing the leader; offline send goes on reconnect
- [ ] Runbook covers the web app's signals
Verify: e2e in CI. Deps: 5–7.

### Checkpoint C: step 2 done apart from the look; review with you.

## Task 9: Strands look
- [x] Tokens from `prism-design/tokens.json`, light and dark, in `packages/tokens` (drift-guarded by a test)
- [x] Components restyled to match `prism-design/web.html`; no behaviour changes
- [ ] Larger first sentence of an answer (needs safe sentence splitting in streamed Markdown)
- [ ] A stopped answer shows the cost of what arrived (the simulated model reports no usage when stopped)
Verify: side-by-side screenshots against the design at 1440 and 390 px; axe still clean. Deps: 8.

## Follow-ups carried from step 1
- [ ] Move the Run object to its own Worker (`apps/runner`) before the first production deploy (ADR 0001)
- [ ] After a restore, send devices' changes newer than the restore point back to the server (review finding 7)
- [ ] Real providers: make sure provider error messages can't carry prompt text into logs (before Phase 1)
