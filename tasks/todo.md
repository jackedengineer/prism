# Step 5 todo

## Task 1: Delete an account (server)
- [x] `DELETE /v1/account` signs every device out and erases the workspace, its answers, reports and sign-in details
- [x] A late device with a valid token is refused, and nothing is recreated
- [x] The hourly job finishes deletions that failed, and removes empty records after 31 days

## Task 2: Report an answer, block an account (server)
- [x] `POST /v1/reports` stores the question and answer as the server has them, once
- [x] A blocked account can read but not ask

### Checkpoint A: server done, deletion checked in every place data is stored

## Task 3: Web
- [x] Settings: account, AI companies, policies, contact, sign out, delete account
- [x] Privacy, terms, support and delete-account pages, readable signed out and without JavaScript
- [x] Report on every finished answer
- [x] Sign-in links to the terms and privacy policy

## Task 4: Phone
- [x] Settings, delete account and Report, as on the web
- [x] Sign-in codes on Android go only to our app
- [x] App icon, splash screen, and only the permissions we need

### Checkpoint B: web and phone tested end to end

## Task 5: Production
- [x] One deploy workflow for staging and production; production in its own database
- [x] Production app builds: an APK for the owner's phone, a bundle for Google Play
- [x] Privacy and deletion pages checked by the smoke test

## Task 6: Google Play
- [x] Data safety, content rating and other declarations written down, matching the code
- [x] Listing text, icon and banner
- [ ] Phone screenshots, taken on the phone

### Checkpoint C: production runs, and the owner's phone has the app

## With the owner
- [ ] Real answers checked on web, Android and iPhone (Expo Go)
- [x] Production address added to the Google sign-in client
- [ ] Monthly spend limit in the Claude Console
- [ ] Play Console: app created, testers added (12 or more, for 14 days in a row)
- [ ] A Google account for Google's reviewers

## Carried over
- [ ] Our own safety check on questions and answers, before a second AI company is added (architecture §12)
- [ ] Verified links on iPhone, with the paid Apple account
- [ ] Smoke test a signed-in socket on staging (needs a test account)
- [x] Report sign-in page failures: a missing Google button is reported from the sign-in pages (22 December: found by the owner, not by an alert)
- [ ] Sentry alert rule for `web.sign_in.google_missing` (runbook, Alerts: "Nobody can sign in"), with the owner
- [ ] After a restore, send devices' changes newer than the restore point back to the server (review finding 7)
- [ ] Notifications, search, background sending
