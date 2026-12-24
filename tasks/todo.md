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
- [x] The same screens and tray, drawn with Reanimated and Gesture Handler
- [x] Android's back button closes the sheet, then the open shape
- [x] The tray rides the keyboard
- [x] Independent review: 11 findings, all fixed test-first (a drag from the message box on Android, a deleted thread's live tray, Threads in the pill, Settings under the list, the first message's wait, and smaller ones)
- [ ] Not run on a device or simulator: every gesture and animation is unproven until it is

### Checkpoint B: web checked in a browser at phone and desktop sizes, light and dark, reduced motion, every animation interrupted
- [x] Checked in full Chromium at 390, 820 and 1280 px, light and dark; 56 browser tests pass, 16 of them the tray's
- [x] Reload while an answer is written: the tray comes back as the pill, and what is typed is never lost (found by CI)
- [ ] Not checked: Safari, Firefox, a real phone's on-screen keyboard

## Task 5: Ship
- [x] Staging deploy passes; first-load budget holds (193 KB of 250)
- [x] Production deploy (web, a9da4e2): sign-in, delete-account and policy pages load in full Chromium
- [x] Phone update published to the preview channel (Expo Go and preview builds, staging)
- [ ] A new production Android build, once the phone Tray has been tried on a device: production builds take no over-the-air updates

# Step 7 todo: the web app on a wide window

## Task 1: Who is signed in
- [x] An account row at the foot of the sidebar: mark, address, sync line; right at once and offline
- [x] Its menu: who is signed in, Settings, Help, Sign out; Escape closes it and nothing else
- [x] Sign out from the menu or Settings; asks only when unsent changes would be lost

## Task 2: Earlier messages stay in view
- [x] On a wide window a new message rests a third of the way down; a phone-sized window keeps the top
- [x] The page still never scrolls by itself while an answer arrives

## Task 3: The sidebar slides
- [x] 240 ms with its column; unusable while leaving; threads in the tray at once
- [x] Ctrl/Cmd+B and reduced motion change it at once

## Task 4: Sign-in and sign-out
- [x] Wide window: one column in the middle under the mark, help at the foot
- [x] Google's button asked for as a pill, the opposite of the page, as wide as the column
- [x] After signing in the screen is never empty; signed-out visitors don't see the app's frame first
- [x] "You're signed out", said once

### Checkpoint: checked in a browser, then shipped
- [x] Full browser suite (71 tests), types, lint, unit tests and the first-load budget (195 KB of 250) pass
- [x] Looked at in full Chromium: 1440 and 390 px, light and dark
- [x] Staging deploy passes, and Google's real button looked at there (found and fixed: a white slab around it on a dark page)
- [x] Found by CI and fixed: one empty frame between the opening frame and the app; a tray test that could see a fading panel's button
- [x] Production deploy (web, ae3c23b): sign-in page loads in full Chromium, light, dark and phone-sized
- [ ] Not checked: the signed-in app on staging or production (needs the owner's Google account); Safari, Firefox

## Step 8: chat first, sign-in second (web)

Slice A, the way in:
- [x] Signed out, the interface itself is the first screen: Home, the tray, "Sign in" at the top right and the sidebar's foot
- [x] Sign-in is a dialog that says why it opened; Escape, a press beside it and its close button put focus back
- [x] What was typed is carried: sent once when Send asked for the sign-in, left in the box otherwise
- [x] Nothing moves on signing in; the screen is never empty
- [x] The account at the top right of every screen, with the same menu; signing out ends on the interface, which says so once
- [x] A link to a thread, opened signed out, asks to sign in and opens there
- [x] Settings as groups of rows; theme (device, light, dark) applied before the first frame; the keys listed; Settings without an account
- [x] The deploy check opens the dialog on `/` against real Google
- [x] Looked at on staging and production in a full browser: Google's button in the dialog, light, dark and phone-sized (production at 38e7bff)

Slice B, chatting:
- [x] The sidebar lists threads under the day they were last active (Pinned, Today, Yesterday, Previous 7 days, Previous 30 days, Older)
- [x] Copy beside your own message, on a wide window with a mouse
- [x] "Couldn't copy" when the browser refuses the clipboard
- [ ] Rename and delete from a thread's row in the sidebar

Slice C, the allowance:
- [x] The server says what today's answers have cost against the limit, to the workspace's own devices only
- [x] Settings: today's usage as a bar and a share ("42% used"), never an amount of money; "Connect to see…" when it can't be read
- [x] Beside the message box: the share left from four fifths used; used up, with when to come back in local time; the box is never locked
- [x] The server's refusal at the limit names no amount
- [x] Read again when an answer ends, when the tab is looked at again, and when the day ends

Slice D, the tray on the web:
- [x] The list of models closes where it was opened: the chip stays in place
- [x] On a wide window the home question is in the middle and the tray opens over none of it

Not checked: the signed-in app on staging or production; Safari, Firefox.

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
- [ ] Phone: a new thread's first message waits for the local save; `startThread` should hand back the thread id before it saves
- [ ] Phone: the tray's edges are animated as layout; measure on a budget Android phone (ADR 0005, consequences)
- [ ] Sentry alert rule for `web.sign_in.google_missing` (runbook, Alerts: "Nobody can sign in"), with the owner
- [ ] After a restore, send devices' changes newer than the restore point back to the server (review finding 7)
- [ ] Notifications, search, background sending

# Step 9: The phone catches up

- [x] Shared with the web in `packages/client`: the guest workspace, carried text, allowance wording and reader
- [x] Signed out, the phone opens on the chat interface with "Sign in" at the top right
- [x] Sign-in is a sheet that says why; typed text is kept and sent once in; no blank screen while the account opens
- [x] A new message rests a fifth of the way down, with the end of the last answer in view
- [x] Settings shows today's usage as a bar and a share; a note by the message box near and at the limit
- [x] Receipts name the model and no amount, on phone and web
- [x] The list of models closes from the chip, in the place it was opened
- [x] ADR 0007; `pnpm check`, `pnpm test`, the web's browser tests (96); staging deployed and opened in a full browser; phone update published to the preview channel; production deployed on 23 December and opened in a full browser
- [ ] With the owner: tried in Expo Go on Android and iPhone

# Step 10: Google sign-in on iPhone and iPad

- [x] Found: the installed Android build is from before Tray and takes no updates; a new production APK is building (23 December)
- [x] Found: on an iPhone the sign-in page stops at Google's button, which signs in through a pop-up; Google says redirect is required on iOS
- [x] On iPhone and iPad the page goes to Google's sign-in page and returns with the token (ADR 0008), with what was typed kept
- [x] Unit tests and browser tests for leaving, returning, saying no, a refused token and a foreign link
- [x] On staging and production (23 December): an iPhone-sized browser gets our button and reaches Google; Google still answers `redirect_uri_mismatch`
- [x] The owner added `/google-return` for both sites; Google now shows its sign-in page for both (checked 23 December)
- [x] The owner signed in from Expo Go on the iPhone (23 December)
- [ ] With the owner: sign in from Safari on the iPhone at prism.jacked.dev; install the new Android build
- [x] Production deploys publish the phone update to the production channel, only for builds with the same native code (ADR 0009)
- [x] One publish script for both channels; CI runs it for production up to publishing
- [x] A production build made with the new rule (25d347aa, 23 December): runtime fd8c3103
- [x] Found and fixed: the deploy computed another runtime (e312fcd8) because Expo guessed the platform list; `app.json` now names it and all three ways of computing agree with the build
- [x] First production deploy with a phone update (23 December, 4ea4103): published for Android runtime fd8c3103, the runtime of build 25d347aa, with no warning
- [ ] With the owner: the new build installed, and a later change seen arriving in it


# Step 11: Compare side by side

- [x] Wire: `run.start` takes `beside`; server and devices store it; snapshot carries it; an older app's read still works
- [x] Server: the `compareModels` setting; at most four models beside each other on one question
- [x] Shared read: every answer to a compared question, which one the thread's line goes through, `turns` and `openEnd` over several answers
- [x] Shared actions: send to several, ask another model beside, reply to the one in front, try again and continue inside a comparison, stop all
- [x] Shared: the pill's words while several are written; the chip's words for several models
- [x] Web: the switch and ticks in the list of models
- [x] Web: columns on a wide window, one at a time when narrow; "Reply to …"; "also answered"
- [x] Web: browser tests at both sizes, with keyboard and screen-reader names
- [x] Phone: threads with comparisons read correctly; Stop stops them all
- [x] ADR 0010, runbook, `pnpm check`, `pnpm test`, browser tests, size budget
- [ ] With the owner: comparing tried on staging, in a real browser, with real answers
- [ ] Then: the phone's own comparison screen and switch (its composer still sends to one model)
- [ ] Later: Differences and Combine, after a test on 10 to 20 real comparisons
