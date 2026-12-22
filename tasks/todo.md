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
- [ ] Settings: account, AI companies, policies, contact, sign out, delete account
- [ ] Privacy, terms, support and delete-account pages, readable signed out and without JavaScript
- [ ] Report on every finished answer
- [ ] Sign-in links to the terms and privacy policy

## Task 4: Phone
- [ ] Settings, delete account and Report, as on the web
- [ ] Sign-in codes on Android go only to our app
- [ ] App icon, splash screen, and only the permissions we need

### Checkpoint B: web and phone tested end to end

## Task 5: Production
- [ ] One deploy workflow for staging and production; production in its own database
- [ ] Production app builds: an APK for the owner's phone, a bundle for Google Play
- [ ] Privacy and deletion pages checked by the smoke test

## Task 6: Google Play
- [ ] Data safety, content rating and other declarations written down, matching the code
- [ ] Listing text and images

### Checkpoint C: production runs, and the owner's phone has the app

## With the owner
- [ ] Real answers checked on web, Android and iPhone (Expo Go)
- [ ] Production address added to the Google sign-in client
- [ ] Monthly spend limit in the Claude Console
- [ ] Play Console: app created, testers added (12 or more, for 14 days in a row)
- [ ] A Google account for Google's reviewers

## Carried over
- [ ] Our own safety check on questions and answers, before a second AI company is added (architecture §12)
- [ ] Verified links on iPhone, with the paid Apple account
- [ ] Smoke test a signed-in socket on staging (needs a test account)
- [ ] Sign-out with changes not yet sent: say how many and ask first
- [ ] After a restore, send devices' changes newer than the restore point back to the server (review finding 7)
- [ ] Notifications, search, background sending
