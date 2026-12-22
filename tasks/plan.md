# Step 5: ready to launch

Goal: a production Prism the owner can install on their own Android phone, that meets Google Play's rules, so the closed test (12 people, 14 days) can start.

Decided by the owner on 22 December 2026: the name is Prism. Production uses the same Neon project as staging. Apple sign-in waits for a paid Apple account. Android is tested on a real phone, iPhone in Expo Go. The support contact is the owner's Gmail address.

## Decisions

1. **One Neon project, two databases.** Production's tables live in their own database, `prism_production`, inside the owner's existing Neon project, reached with the same login. Sharing the very same tables would let a staging deploy change production, and deleting an account on one side would strand its threads on the other.
2. **Deleting is a request that can't be lost.** Postgres records it and signs every device out in one transaction; the workspace and its answers are then erased. If that part fails, an hourly job finishes it. The empty record (random ids, no email) is removed 31 days later, after backups have expired.
3. **A deleted workspace refuses everyone**, including devices whose 15-minute token is still valid, and never recreates itself.
4. **Reports are read by the server from the thread**, not taken from the app, so nobody can report words an answer never said. Each one raises its own Sentry issue (ids only), which emails the owner.
5. **Our own safety check waits.** Every model today is Claude, which declines restricted requests itself, and declined answers keep no text. We add plain rules to the instructions, reports, and blocking. A separate check on every question returns when a second AI company does (ADR 0004).
6. **Sign-in codes on Android go to one named app.** The page opens an `intent:` address with our package name, so another app that claims `prism://` never sees the code. This needs no certificate files, unlike verified links. iPhone's sign-in sheet already returns only to the app that opened it.
7. **Public pages are plain HTML**, readable without JavaScript, on the same host as the app.

## Order

Server (deletion, reports, blocking) → shared client → web (settings, public pages, report) → phone → icon and app settings → production deploy → documents for the Play Console → review → ship.

## Risks

| Risk | What we do |
|---|---|
| Something of a deleted account survives | A test lists every table and object and checks each one |
| Privacy page says something the code doesn't do | Tests tie its facts to the code; each data type is listed with where it is stored |
| Production deploy breaks staging | Same workflow file for both, with the environment as its only difference |
| Strangers run up the AI bill | Daily limit per person already there; the owner sets a monthly limit in the Claude Console |
