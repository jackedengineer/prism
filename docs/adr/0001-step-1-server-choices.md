# ADR 0001: Server choices for step 1

Status: accepted, 17 December 2026

## Context

Architecture decisions D2 and D3 put each workspace and each answer in its own Durable Object, with the Run object deployed as a separate Worker. Step 1 builds both, with simulated answers.

## Decisions

1. **Run object lives in `apps/api` for now.** D3 deploys it separately so app releases can't restart running answers. Until there are releases to protect, one Worker keeps local development and tests simple. The Run code has its own module, binding and class, so moving it to `apps/runner` changes only Wrangler config: a `script_name` on the `RUN` binding and a new Worker. Do this before the first production deployment. **Done before the first staging deploy:** `apps/runner` hosts the class, `RUN` carries `script_name: "prism-runner"`, and the runner reaches workspaces with `script_name: "prism-api"`. Local development runs both with `wrangler dev -c wrangler.jsonc -c ../runner/wrangler.jsonc`. Unit tests still run both classes in one Worker (`apps/api/test/worker.ts`) so a whole answer can be followed in one process.

2. **Every 50 ms batch of text is saved, not every 250 ms.** The architecture saves every 250 ms to limit write cost. Saving each batch means an event never reaches a device before it is stored, so offsets can't be reused after a crash and a resuming device never sees text twice. A 30-second answer writes about 600 rows; at expected usage the cost is negligible. Revisit if write cost shows up in the bill.

3. **Run state machine lives in the alarm handler.** `start` only records the request and sets an alarm. The alarm calls the model after recording `provider_called = 1`. If the object restarts, the alarm runs again and can tell whether the provider may already have been billed: if so, the answer is marked interrupted instead of calling again (architecture §9).

4. **Starting an answer requires its question to be the thread's open end.** If another device moved the thread first, the question is kept as a branch and the start is rejected with a message, rather than answered on a stale thread (§8: "its answer waits for a yes").

5. **Socket auth rides in a subprotocol.** Browsers can't set headers on WebSockets, and a token in the URL would be written to request logs. The client offers `prism.v1, prism.auth.<token>`; the server answers `prism.v1`.

## Consequences

- Moving the Run object out is a known follow-up (tracked in `tasks/todo.md`).
- Recovered messages need a 30-day purge; added with the workspace's housekeeping alarm.
