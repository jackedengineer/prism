# Step 6 todo

## Task 1: Tokens and fonts
- [x] `tray.json` is the token source: colours for both themes, type, corners, sizes, springs
- [x] Contrast tests pass, and a test keeps the tokens equal to the prototype's values
- [x] Web and phone load Figtree, Bricolage Grotesque and Geist Mono; the old faces are gone

## Task 2: Shared tray logic
- [x] A pure reducer in `packages/client` says which shape the tray has after each event
- [x] The status pill's words ("Opus is thinking", "Writing · 35 words") come from one function

### Checkpoint A: both apps build and pass their tests on the new tokens

## Task 3: Web
- [x] Home: greeting, suggestions, the tray
- [x] Thread: your message as a bubble, the answer as plain text, a receipt line
- [x] Tray shapes: composer, status pill with Stop, answer actions, models
- [x] Threads sheet on narrow screens: drag, flick, tap; settings and sync state inside it
- [x] Wide screens: sidebar kept, tray at the foot of the column
- [x] Every earlier browser test still passes, changed only where the screen changed

## Task 4: Phone
- [ ] The same screens and tray, drawn with Reanimated and Gesture Handler
- [ ] Android's back button closes the sheet, then the open shape
- [ ] The tray rides the keyboard

### Checkpoint B: web checked in a browser at phone and desktop sizes, light and dark, reduced motion, every animation interrupted
- [x] Checked in full Chromium at 390, 820 and 1280 px, light and dark; 56 browser tests pass, 16 of them the tray's
- [x] Reload while an answer is written: the tray comes back as the pill, and what is typed is never lost (found by CI)
- [ ] Not checked: Safari, Firefox, a real phone's on-screen keyboard

## Task 5: Ship
- [ ] Staging deploy passes; first-load budget holds
- [ ] Production deploy
- [ ] Phone update published; a new Android build only if native code changed

## With the owner
- [ ] Tray tried on a real phone: web, Android, iPhone (Expo Go)
  - Threads sheet: drag up from the tray (also starting on the message box), pull down from the top of the list, flick both ways
  - The tray rides the keyboard, with gesture and 3-button navigation; Android back closes the sheet, then the panel
  - Smoothness of the tray changing shape on a budget Android phone; Reduce Motion; haptics
- [ ] Real answers checked on web, Android and iPhone (Expo Go)
- [ ] Monthly spend limit in the Claude Console
- [ ] Play Console: app created, testers added (12 or more, for 14 days in a row)
- [ ] A Google account for Google's reviewers
- [ ] Phone screenshots for Google Play, taken on the phone (after Tray)

## Carried over
- [ ] Our own safety check on questions and answers, before a second AI company is added (architecture §12)
- [ ] Verified links on iPhone, with the paid Apple account
- [ ] Smoke test a signed-in socket on staging (needs a test account)
- [ ] Sentry alert rule for `web.sign_in.google_missing` (runbook, Alerts: "Nobody can sign in"), with the owner
- [ ] After a restore, send devices' changes newer than the restore point back to the server (review finding 7)
- [ ] Notifications, search, background sending
