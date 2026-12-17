# Step 1 tasks

Commands: `pnpm test` (all tests), `pnpm check` (types and lint), `pnpm -F <pkg> test` (one package).

## Task 1: Repository foundation
- [x] pnpm workspace with `apps/*` and `packages/*`; strict shared tsconfig; Biome; Vitest 4
- [x] `pnpm check` and `pnpm test` pass on an empty package
- [x] GitHub Actions runs install, check and test on every push and pull request
- [x] `CONSTRAINTS.md` records the quality bar; `CLAUDE.md` records conventions
Verify: CI green. Deps: none.

## Task 2: Protocol schemas (`packages/protocol`)
- [x] Change (op) union for the fixed list in architecture §8, with UUIDv7 IDs
- [x] Sync messages (hello, changes, ack, reject, catch-up), run events (§17), error shape
- [x] Round-trip and rejection tests for every schema
Verify: `pnpm -F @prism/protocol test`. Deps: 1.

## Task 3: Observability (`packages/observability`)
- [x] JSON logger with levels, trace and span IDs, child context
- [x] Redaction: message text and secrets can never reach a log line (allowlisted fields)
- [x] Error reporter interface; Sentry adapter enabled only by DSN
Verify: unit tests, including a redaction test. Deps: 1.

### Checkpoint A: tasks 1–3 pass check and test; CI green.

## Task 4: Workspace object (`apps/api`)
- [x] SQLite tables from architecture §7 (step 1 subset: threads, messages, branches, drafts, runs, settings, ops)
- [x] Apply a change: validate, check, assign next sequence, store, broadcast; same op ID twice is applied once
- [x] Catch-up from a sequence; socket with hibernation; `POST /changes` fallback
- [x] Rules from §8: head moves only if the parent is still the end; rename last-writer-wins; delete wins
Verify: workerd tests. Deps: 2, 3.

## Task 5: Run object with simulated provider
- [x] Simulated provider streams deterministic text; can stall, fail before text, cut off midway
- [x] Events stored with offsets, saved every 250 ms; `GET /v1/runs/:id/events?offset=` resumes (SSE)
- [x] Stop; restart before the call starts again; restart after the call marks interrupted
Verify: workerd tests for each failure in §9. Deps: 2, 3.

## Task 6: Workspace and Run together
- [x] `run.start` change creates the run after the message it depends on; status changes sync to all devices
- [x] The finished answer is appended as a message; head does not move
- [x] Same run requested twice starts one run
Verify: workerd integration test. Deps: 4, 5.

### Checkpoint B: server side complete; all tests pass.

## Task 7: Client sync engine (`packages/sync`)
- [ ] Async database interface; Node adapter for tests
- [ ] Local write and outbox in one transaction; send, ack, reject with rollback
- [ ] Connection with backoff and jitter; catch-up on reconnect; epoch mismatch triggers fresh copy and outbox replay
Verify: unit tests against an in-process server. Deps: 2.

## Task 8: Convergence
- [ ] fast-check: random changes on 2–4 devices with random disconnects; all devices match the server
Verify: 10,000 runs locally, a smaller count in CI. Deps: 6, 7.

## Task 9: End to end and operations
- [ ] Node client syncs and streams an answer from `wrangler dev`
- [ ] `observability` enabled in wrangler config; health route; request logs with trace IDs
- [ ] `docs/runbook.md`: how to read logs, trace one answer, and what each alert means
Verify: e2e script passes. Deps: 6, 7.

### Checkpoint C: step 1 done; review with you before the web chat.

## Follow-ups found while building
- [ ] Move the Run object to its own Worker (`apps/runner`) before the first production deploy (ADR 0001)
- [ ] Purge Recovered messages after 30 days and trim the change log, in a housekeeping alarm
- [ ] Web app routing: React + Vite with TanStack Router and TanStack Virtual (decided 17 Dec)
