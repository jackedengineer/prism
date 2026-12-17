# Implementation plan: Step 1, sync engine and answer service

Source spec: `docs/02-architecture.md` (sections 5–9, 17–20). This plan covers the first slice of Phase 0: the server core and the shared client sync engine, with simulated answers. No user interface yet.

## Overview

A workspace lives in one Durable Object that orders every change. Each answer runs in its own Durable Object that streams text from a model and can be resumed from an offset by any device. Clients keep a full SQLite copy, write locally first, and sync through an outbox. In this step the model is a simulated provider that can also stall, fail and cut off, so every failure path is testable without paid keys.

## Decisions for this step

| Decision | Why |
|---|---|
| pnpm workspaces, TypeScript strict, Biome, Vitest 4 | Few tools, fast, one config each. Vitest 4 because `@cloudflare/vitest-pool-workers` requires it |
| Zod schemas in `packages/protocol` are the only source of wire types | Client and server validate the same shapes (architecture §17) |
| Run object lives in `apps/api` for now, behind its own module and binding | Separate deployment (D3) matters once there are releases to protect running answers from. Moving it to `apps/runner` is a config change, recorded in `docs/adr/0001` |
| `packages/sync` talks to SQLite through a small async interface | Same code on expo-sqlite, browser SQLite and Node (tests) |
| Logging is structured JSON from day one, with content never logged | Workers Logs ingests JSON; one trace ID follows a change and an answer across objects (architecture §18) |
| Error tracking through Sentry, switched on by a DSN secret | Works with no account in dev and CI; one secret to enable in production |
| Auth in this step: short-lived signed tokens (HS256) with a dev-only issuing route | Real sign-in is Phase 1. The token check sits where the real one will |
| Money (reserve and settle) is not in this step | Account object comes with Phase 1 billing; the run lifecycle already records `usage` so it slots in |
| Scale is not a goal | No sharding, caching layers or load testing. Correctness, recovery and observability are |

## Task list

See `tasks/todo.md` for acceptance criteria and verification per task.

1. Repository foundation: workspace, TypeScript, lint, test, CI, CONSTRAINTS.md
2. `packages/protocol`: change, sync message, run event and error schemas
3. `packages/observability`: logger, trace context, redaction, error reporting hook
4. Workspace object: storage, apply changes in order, idempotent IDs, catch-up, socket broadcast, HTTP fallback
5. Run object and simulated provider: stream with offsets, periodic save, resume, stop, interruption
6. Workspace ↔ Run: starting an answer is a change; run status syncs; the finished answer is saved as a message
7. `packages/sync`: local tables, outbox in one transaction, connection with backoff, catch-up, rollback of rejected changes
8. Convergence: property-based test with random changes and disconnects across devices
9. End to end against the local Worker; observability wiring and runbook

Checkpoints after tasks 3, 6 and 9.

## Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Durable Object test tooling differs from production behaviour | Medium | Tests run in workerd via vitest-pool-workers, not mocks; task 9 runs against `wrangler dev` |
| Sync protocol design mistakes surface late | High | Property-based convergence test (task 8) before any UI is built on top |
| Hibernating sockets lose in-memory state | Medium | All state in SQLite storage or socket attachments; tests cover wake-up |

## Open questions (not blocking this step)

- Cloudflare account for deploying, and a Sentry project for errors. Needed before anything goes online.
- Which sign-in methods for Phase 1 (Apple, Google, email link).
