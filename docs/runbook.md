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

## Alerts

Symptom-based, two severities. Set up at the first deploy (Cloudflare notifications on Analytics Engine queries, and Sentry alert rules).

| Alert | Severity | Condition | First check |
|---|---|---|---|
| Answers interrupted | Page | `run_finished` with status `interrupted` or `failed` above 1% of answers for 10 min | Group `run.finished` by `model`. One model: provider trouble. All models: our deploy, see "Follow one answer" |
| API errors | Page | `http_request` 5xx above 1% for 5 min | `http.unhandled` logs and Sentry, grouped by `route` |
| Slow first word | Ticket | p95 `run_first_text` minus provider time above 150 ms for 1 h | `queuedMs` on `run.started`: high means dispatch is slow |
| Sync rejections | Ticket | `sync_apply` non-`ok` outcomes above 2% for 1 h | Group `sync.rejected` by `code` and `type`. A jump after an app release suggests a client bug |
| Resets | Ticket | `sync.reset` more than 20 per hour | `reason`: `new_device` and `too_far_behind` are normal (a new sign-in, or a device offline longer than the 30-day history); `restored` is expected after a restore; `unknown_position` means a client claims a position the server never had |
| Cross-workspace access | Page | Any `forbidden` from `sync.rejected` or a token for one workspace used on another | Treat as a security incident |

## Local development

```sh
cp apps/api/.dev.vars.example apps/api/.dev.vars   # then set AUTH_SECRET
pnpm -F @prism/api dev                              # http://localhost:8787
curl -X POST localhost:8787/dev/token               # a token, user, device and workspace
pnpm -F @prism/testing test:e2e                     # end-to-end against wrangler dev
```

Simulated models: `sim/echo` answers normally; `sim/fail-early`, `sim/cutoff` and `sim/stall` fail in the ways the architecture plans for.
