# ADR 0004: Safety at launch, and deleting an account

Status: accepted, 22 December 2026

## Context

Google Play requires an app with AI answers to prevent restricted content, to let people report an answer without leaving the app, and to act on those reports ([AI-generated content](https://support.google.com/googleplay/android-developer/answer/14094294)). It also requires that an account can be deleted from the app and from a web page, with its data ([account deletion](https://support.google.com/googleplay/android-developer/answer/13327111)). The architecture (§12) plans a safety check of our own on every question and answer.

## Decisions

1. **No safety check of our own at launch.** Every model we offer is Claude. It is trained to decline what Google restricts, Anthropic runs its own classifiers on top, and a declined answer keeps no text (ADR 0003). A second check on every question would slow each answer and cost money to repeat that work. Google's guidance calls filters a best practice, not a requirement. **The check becomes required before a second AI company is added.**
2. **The limits are in our instructions too**, so they hold in stories and role play, where a model is most easily led.
3. **Reports quote our copy, not the app's.** The app names the answer; the server reads the question and answer from the workspace. Nobody can report words an answer never said.
4. **Each report is its own Sentry issue**, with ids and the reason only, so the owner gets an email for every one. The words are in Postgres (`content_reports`), the only place outside a workspace that holds what someone wrote. They go with the account, or after 180 days.
5. **A block stops new answers, nothing else.** A blocked person can still read and delete what is theirs. It is part of the access token, so it takes hold within 15 minutes.
6. **Deleting is recorded before it is done.** One Postgres transaction marks the account deleted, removes sign-in details and reports, and signs out every device. Then the workspace erases each answer's own copy and itself. Whatever fails is retried every hour, and a deletion that keeps failing raises an error.
7. **A deleted workspace leaves one marker, "gone".** Without it, a device whose 15-minute token is still valid would quietly create the workspace again. The record left in Postgres holds random ids and dates, and is removed 31 days after the content, when every backup of it has expired.
8. **Deleting doesn't undo a block or give a new daily allowance.** The same Google account could otherwise delete, sign in again and carry on. A keyed hash of its id stays for two days with that day's spending, or for a year when the account was blocked (`former_identities`). The key is the Worker's secret, so a copy of the database can't be checked against guessed ids. The privacy policy says so.
9. **The app names the account it is deleting.** A browser can be signed in as someone else in another tab by the time a person confirms. The server refuses when the two differ.

## Consequences

- Someone has to read reports. The runbook ("Reports") has the queries. We don't promise a reply time in the app.
- After restoring Postgres from a backup, accounts deleted since then come back as records. Their workspaces stay erased, because the marker is in the workspace. The first request from one of their devices deletes them again; for the rest, run the deletion by hand (runbook, "Restore").
