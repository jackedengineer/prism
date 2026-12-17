# ADR 0002: History retention, stream cleanup and token expiry

Status: accepted, 17 December 2026

## Context

An independent review of step 1 found that deleted text survived in the change log, storage grew without limit, finished answer streams were kept forever, and a socket stayed authorised after its 15-minute token expired.

## Decisions

1. **Deleted means deleted, including history.** Deleting a thread rewrites its earlier changes in the log with placeholders that still pass validation. The deleted row is reset the same way on server and device (no title, title source `auto`), so a device that rebuilds from history matches the server exactly. The convergence test found the mismatch before this rule.
2. **30-day change log.** A daily housekeeping alarm removes changes and Recovered messages older than 30 days and records the cut-off (`log_floor`). A device behind the cut-off, or a new device, gets a fresh copy instead of the history. A new device would otherwise replay every change ever made.
3. **One alarm per workspace does two jobs.** Run dispatch retries (every 2 s while any is pending) take priority; otherwise the alarm is set to the next housekeeping time.
4. **Answer streams are short-lived.** The stream is the live view of an answer; the saved message in the workspace is the record. A stream is deleted an hour after the answer is saved, and at once when its thread is deleted. Either way a small marker stays, so a late or repeated start can never run the answer again (that would bill twice). Deleting a thread settles its unfinished answers as `stopped` in the workspace, because a deleted stream never reports back. If a delete lands while an answer is being handed over, the workspace repeats the delete afterwards. Reading an unknown run creates no storage.
5. **Tokens are checked on every socket message and every change sent out.** The expiry travels to the Workspace object with the socket. Keep-alive pings are answered without waking the object, so an idle socket can stay open past expiry, but it receives nothing: the next change for it, or its next message, gets `unauthorized` (retryable) and a close with 4401; the app reconnects and asks for a fresh token. A non-retryable `unauthorized` still stops sync.

## Consequences

- A device offline more than 30 days loads a fresh copy; its unsent changes are replayed on top. Changes it had received but that the server later lost in a restore are not sent back yet (follow-up in `tasks/todo.md`).
- Late readers of a stream (more than an hour after it finished) read the saved message instead.
