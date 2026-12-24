# Step 6: Tray

Goal: replace the app's first design with **Tray**, on the web and on the phone, without changing what the app does or how it syncs.

Decided by the owner on 22 December 2026: of the three prototypes in `prism-design/directions/`, build Tray only. Folio's reading page and Spectrum's compare are not part of this step.

## What Tray is

The page above is only for reading. One tray at the thumb does everything else and changes shape instead of sending you to another screen: composer, thinking pill, answer actions, models, threads. `prism-design/directions/tray.js` and `tray.css` are the reference for layout, wording and motion; `docs/adr/0005-tray.md` has the reasons.

## Decisions

1. **Tokens first.** `packages/tokens/src/tray.json` becomes the one source of colour, type, corners and motion for both apps. A test keeps it equal to the prototype's values.
2. **One state machine for both apps.** Which shape the tray has, and what each event does to it, lives in `packages/client` as a pure reducer with tests. Each app only draws it.
3. **The tray has four shapes and one sheet**: composer, status pill, answer actions, models, and the threads sheet. Reporting an answer and allowing an AI company stay as they are (a dialog on the web, a sheet on the phone), because the stores' rules depend on their wording and steps.
4. **Wide screens keep the sidebar.** The tray sits at the foot of the reading column and morphs the same way. The threads sheet is for narrow screens and for a hidden sidebar.
5. **Keyboard actions never animate**, and every animation can be interrupted. Reduced motion keeps fades and drops movement.
6. **Nothing server-side changes.** No change to sync, runs, storage or the protocol.

## Order

Tokens and fonts → shared tray logic → web and phone in parallel (each in its own worktree) → review, interruption and worst-case checks → staging → production → phone update.

## Risks

| Risk | What we do |
|---|---|
| A redesign quietly drops a feature (drafts, Stop, retry, report, offline notices, shortcuts) | The existing browser and phone tests stay; they change only where the screen itself changed |
| The tray fights the on-screen keyboard | Web: the tray follows the visual viewport. Phone: it follows the keyboard's own animation. Both need a check on a real phone |
| The phone version can't be seen from here | Built from the same tokens and state machine as the web version, which can; the owner tries it in Expo Go |
| The first-load budget (250 KB) | No animation library on the web; springs are ~1 KB of our own code. The budget script runs in CI |


# Step 7: The web app on a wide window

Goal: fix what makes the web app feel like a phone screen on a desktop, without changing the design system or the phone app. Asked for by the owner on 23 December 2026. Reasons and measured references: `docs/adr/0006-desktop-web.md`.

## Decisions

1. **Web only.** Nothing under `apps/mobile` changes. A phone-sized browser window keeps its layout too.
2. **Add to Tray, don't redesign it.** Same tokens, fonts, colours and curves. New parts follow its rules: what you act with is the opposite of the page; a key never animates.
3. **Four things the owner named**: who is signed in is always visible; earlier messages stay in view after sending; the sidebar slides; sign-in and sign-out are finished experiences.
4. **Nothing server-side changes.**

## Risks

| Risk | What we do |
|---|---|
| A change near Google's button stops sign-in again | Nothing around it is hidden, faded or moved; the deploy check against real Google must pass on staging before production |
| Google's button looks wrong in its new shape | Looked at on staging in a full browser before production |
| The new landing place leaves too little room for an answer on a short window | The distance scales with the window's height and is capped; checked at 420 px tall |

---

# Step 8: Chat first, sign-in second (web)

The owner's words (23 December): "the person should directly land on the chat interface, and there has to be a small button on the top right, maybe for the sign in and everything. keep the user experience as the top most priority … for sign in, settings page as well", then: "engineer the best possible user experience on this application in every aspect of it, whether it's chatting, sign in, sign out, upgrading to pro, or whatever it is", keeping the design system. Decisions are in ADR 0006, 10 to 14.

## What it covers

1. **Web only**, as in Step 7. Nothing under `apps/mobile` changes.
2. **Slice A (this commit): the way in.** Guest landing, sign-in dialog, what was typed is carried and sent, the account at the top right, Settings as rows with a theme and the keys.
3. **Slice B: chatting.** From measured references (research of 23 December): jump to latest with hysteresis, copy feedback in place, thread list grouped by day, actions on the question, the limit said beside the message box with its reset time.
4. **Slice C: the allowance.** A usage bar in Settings and a note beside the message box near the limit, as a share of the day and never as an amount of money (the owner's decision). It needs a new read on the server, so it is its own slice.
5. **Slice D: the tray on the web.** The list of models closes where it was opened (the chip stays in place), and on a wide window the home question is in the middle of the room above the tray, so the tray opens over none of it. ADR 0006, decisions 17 to 19.

## Not in this step

- **Paid plans.** There is no plan to upgrade to: no price is decided, no payment provider is set up, and in the Android app Google requires its own billing for digital goods. Slice C shows the allowance honestly; a paid plan is the owner's decision.
- **Answers without an account.** They would be paid for by the owner with nothing to count them against.

## Risks

| Risk | What we do |
|---|---|
| The sign-in dialog stops Google's button | The dialog is moved, never faded or hidden; the deploy check opens the dialog on staging against real Google |
| A typed message is lost or sent twice on sign-in | Carried once, tested: sent once when Send asked for the sign-in, left in the box otherwise |
| The guest interface reads or writes something | Its database holds nothing and drops every write; it is never the tab that syncs |

# Step 9: The phone catches up

The web moved ahead of the phone app in Steps 7 and 8, on the owner's instruction to leave the phone alone. On 23 December the owner asked for the changes that matter most to be carried over, without making the phone a copy of the web. ADR 0007.

## What it covers

1. **Chat first.** Someone who isn't signed in opens on Home and the tray, over a workspace that holds nothing (the same one the web uses, now in `packages/client`). A small "Sign in" button is at the top right.
2. **Sign-in is a sheet on that screen.** It says why it opened, has the one way in, the age and terms line, and "Not now". What was typed stays in the box and is sent once the person is in. The account's data opens behind the sheet: no blank screen.
3. **A new message keeps the end of the last answer in view.** It rests about a fifth of the way down the page, not at the top. The first message of a thread still starts at the top.
4. **Today's usage.** A bar and a share in Settings, and a note by the message box from four fifths used. Same wording and reader as the web (`packages/client`).
5. **No amounts of money on messages**, on the phone and the web: a receipt names the model, not the cost.
6. **The list of models closes where it was opened.** The chip stays in its place at the foot of the list.

## Not in this step

- The web's theme choice, keyboard list and sidebar: the phone follows the system's theme and has no keyboard or sidebar.
- A new production Android build: after the owner has tried this in Expo Go.

## Risks

| Risk | What we do |
| --- | --- |
| None of this can be seen on a device from here | Component tests on every behaviour; the owner tries it in Expo Go before a production build |
| The sign-in sheet hides the terms line at large text sizes | Everything in the sheet scrolls together, as the permission sheet does |
| A guest's screens write to a database that isn't there | The guest workspace drops every write; the tests run the real screens over it |

# Step 11: Compare side by side

The reason to choose Prism (brief A4): one question, several models, the answers next to each other. The owner chose it on 24 December 2026 over search and attachments. The data model was built for it (architecture D4: answers to one question are siblings); nothing so far shows more than one.

## What it covers

1. **Ask several models at once.** The list of models has a switch, "Ask several at once". With it on, the rows are ticks instead of one choice (two to four; three exist today), the chip names them ("Opus + Sonnet", "3 models"), and Send asks them all. It stays on until it is turned off, on every device, like the choice of model.
2. **A second opinion on an answer already there.** "Ask another model" in an answer's actions puts the new answer beside the one on screen, which is not asked for again. This replaces "Try another model", which hid the first answer.
3. **Side by side on a wide window**: one column per answer under the question, each at least 360 px wide, each with its model and what it is doing. Narrower than that, and on the phone-sized window: one answer at full width, under a row that names every model and its state, with the first to start writing on show. Never by swiping.
4. **One is replied to.** The answer in front (pressed column, or the tab on show) is the one the next message replies to, and the message box says so: "Reply to Sonnet". Sending keeps that answer as the thread's line. The others stay with the question: "Opus and Haiku also answered" opens them again.
5. **Each answer fails or stops on its own.** One refused, failed or cut off says so in its place, with Try again or Continue for that model only. Stop stops them all. The pill counts: "Comparing · 1 of 3 answered".
6. **The phone app shows the same threads correctly from the first day** (the kept answer; at an open comparison, the first answer), through the shared read. Its own comparison screen and the switch come next, after the owner has seen the web.

## Decisions

- **One new field on the wire**: `run.start` may say `beside: true`, "show this next to the answers already there". Without it a new answer replaces what is shown, as Try again always has. A group id (the architecture's `compare_group_id`) would need a second step to join an answer that already exists; "beside" covers both ways in with one rule. Older apps ignore the field and show the newest answer, as now.
- **Which answer a thread's line goes through is read from the tree**, not stored: the one the next message replies to. Until there is one, the screen decides which is in front; nothing is written for looking.
- **No Keep button yet.** Replying is keeping. A Keep that isn't a reply only folds the others away, which "also answered" does in reverse; it can come with Differences.
- **Each answer is admitted on its own**, not all or none as the architecture says. Three answers where one is refused (today's allowance, a model down) are worth more than none, and the refused one says why where its answer would be. Recorded in ADR 0010.
- **The compare set is a synced setting** (`compareModels`: model ids, or empty for off), checked by the server like `defaultModel`.

## Not in this step

- **Differences** and **Combine**. The brief's signature screen needs a test on ten to twenty real comparisons first (open since the design brief), and a second kind of run on the server.
- Time and cost per answer: the owner asked for no amounts on messages; the server doesn't record how long an answer took.
- The phone's comparison screen and switch (next, see 6), other companies' models, comparing an answer that isn't the thread's last.

## Risks

| Risk | What we do |
| --- | --- |
| Three answers at once spend the day's allowance three times as fast | The chip always says how many models the next message goes to; each answer is held against the allowance before it starts; the usage bar is one press away |
| A thread read by the phone or an older tab shows a comparison wrongly | The shared read picks one answer for every question whatever the screen can draw; tests cover a comparison read through the single-answer path |
| Columns too narrow to read | Columns only when each gets 360 px; otherwise the one-at-a-time layout, tested at both sizes |
| The wrong answer is replied to | The message box names the model; the test sends a follow-up and checks its parent |
