# Implementation plan: Step 2, web chat

Source spec: `docs/02-architecture.md` (D1, D7, §4 web targets, §8, §15 web app) and `docs/03-design-brief.md` (A1–A3, §9, §11–§16). Step 1 is archived in `tasks/archive/`.

## Overview

A working web chat on top of the step 1 sync engine, with simulated answers. The browser keeps a full SQLite copy of the workspace in the origin private file system, so threads open instantly, sending echoes in under 50 ms and the app works offline. Answers stream from the Run object and resume after a reload. The visual design is the Strands direction; its files are on the Mac, so the look is one token-and-component layer applied last (task 9), and everything before it is built so that layer can change without touching behaviour.

## Decisions for this step

| Decision | Why |
|---|---|
| React 19 + Vite 8, TanStack Router (code-based routes), TanStack Virtual | Decided 17 Dec. No server rendering: the app is local-first, so the server has nothing useful to render |
| No TanStack Query for workspace data | Workspace data comes from local SQLite queries that re-run on change. Query is added only when a server-only call needs it |
| `@sqlite.org/sqlite-wasm` 3.55 in a dedicated worker, `opfs-sahpool` with `preserveOnInitFailure` | Architecture D1. The default deletes the database if it fails to open, which would lose unsent messages |
| One leader tab holds the database (Web Locks); other tabs send it queries over a BroadcastChannel | `opfs-sahpool` allows one connection per origin. Proved by a two-tab browser test |
| In-memory database when OPFS is missing (some private windows) | Sync still works; data is reloaded from the server next time. The app says so |
| Tailwind 4 with our own tokens in `packages/tokens` | Tokens are shared with the phone app later (D7). Provisional neutral values until the Strands files arrive |
| Markdown: `marked` lexer, finished blocks frozen, only the last block re-parsed, once per frame | Architecture §15. Streaming never re-renders what has already been read |
| Dev sign-in uses the step 1 `/dev/token` route | Real sign-in is Phase 1. Token handling sits where the real one will |
| Client telemetry: errors to Sentry (DSN optional); a few allowlisted timings to `POST /v1/telemetry`, written to Analytics Engine | Same rule as the server: ids and timings, never content |
| Tests: Vitest browser mode on Chromium for the database and components; Playwright for end to end against `wrangler dev` | The database layer only exists in a real browser; mocks would prove nothing |

## Task list

See `tasks/todo.md` for acceptance criteria and verification per task.

1. Web app foundation: Vite, React, router, Tailwind, tokens, bundle budget, CI
2. `packages/db-web`: SQLite in a worker on OPFS, leader tab, follower proxy, memory fallback
3. Session and sync wiring: dev sign-in, sync client, live queries, sync status
4. Home and sidebar: thread list (virtualised), new thread from the composer, routes
5. Thread: message path, composer, answers streaming with resume and stop, footer, copy
6. States: offline and waiting to send, failed and stopped answers, rejected changes, empty states
7. Keyboard and accessibility: shortcuts from brief §15, focus, screen reader announcements, axe
8. Client telemetry and end-to-end tests: echo and first-word timings, Playwright flows, budgets in CI
9. Strands look: tokens and components from `design/` (blocked until the files are in the repo)

Checkpoints after tasks 2, 5 and 8.

## Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Multi-tab handover loses or duplicates a write | High | Writes carry op IDs; follower resends unconfirmed calls to the new leader; two-tab test kills the leader mid-write |
| OPFS start fails and wipes the database | High | `preserveOnInitFailure: true`, open only while holding the lock, retry with backoff, then fall back to memory without deleting |
| Streaming re-renders make long answers janky | Medium | Frozen blocks, one parse per frame, virtualised thread; checked by a long-answer test |
| First-load JavaScript over 250 KB | Medium | SQLite WASM loads in the worker, not the main bundle; budget check fails the build |
| Design files arrive late | Medium | Behaviour is finished and tested first; task 9 changes tokens and component styles only |

## Open questions

- The `design/` folder from the Mac: upload it to the repo, or share it through Remote Control. Needed for task 9.
- Cloudflare account and Sentry project, before anything goes online.
