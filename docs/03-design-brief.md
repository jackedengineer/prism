# Design brief: Prism

You are designing a new product from scratch. This document is all you need. Prism is a placeholder name, so keep the wordmark simple and easy to replace.

## 1. The product

Prism is an AI workspace for people who use several AI models. You ask a question once, get the best answer, and keep the work.

**Prism is mobile first.** The phone app is the main product. The web app is its equal partner on a bigger screen. When the same person is signed in, both show the same threads, drafts and running answers. Design every feature on the phone first. If an idea only works with a mouse or a wide screen, it isn't finished.

Today these people juggle ChatGPT, Claude, Gemini and others, or use an app that puts all the models behind one text box. That fixes the subscriptions problem. It leaves four others:

- **Which model should I use?** There are dozens, with nearly identical descriptions.
- **Can I trust this answer?** Checking it with a second model means doing everything again.
- **What did that cost, and what did the model actually see?** Nobody tells you.
- **Where is that answer from March?** Buried in a list of titles.

Prism answers all four without feeling complicated, on a screen the size of a hand. **That last part is your job.** The design decides whether it feels like a cockpit or like a quiet desk where everything is within reach.

## 2. Who it's for

**Maya, product engineer.** In the app 40 times a day. Asks from her phone on the train, then carries on at her desk with the keyboard. Asks short questions, pastes code, hates waiting.

**Tomás, independent researcher.** Works in long sessions with PDFs. Sends papers to Prism from his phone as he finds them, and reads the answers later. Compares answers before trusting them.

**Priya, founder.** Moves between pricing, hiring and investor updates. Uses the phone one-handed between meetings. Wants drafts she can keep and edit. Watches her spending.

**Design for their real conditions:** one hand, 20 seconds, bad signal, bright sunlight, constant interruption. They are all experienced, so design for the hundredth day, then make the first day easy.

## 3. Principles

Use these to settle arguments. Each has a test.

1. **The answer is the interface.** Reading comes first and controls stay quiet. *Test: blur the screen. The answer should be the clearest thing on it.*
2. **Instant, always.** Nothing waits for the network before responding. *Test: no spinner appears after Send. Your message is simply there.*
3. **One thumb.** *Test: every main action can be reached by the thumb of the hand holding the phone.*
4. **Interruption is normal.** *Test: lock the phone at any moment and come back an hour later. Nothing is lost, and nothing has moved.*
5. **Explain without being asked twice.** Choices the app makes are shown in one short line, with detail one tap away. *Test: a new user can say why a model was picked.*
6. **Nothing is lost.** Edits, retries and branches keep the originals. Destructive actions can be undone. *Test: no action makes a user afraid to try it.*
7. **At home on each device.** One brand, with each platform's own habits. *Test: an iPhone user, an Android user and a keyboard user each feel it was made for them.*
8. **Money in plain numbers.** Show dollars and cents, never mystery bars or symbols. *Test: the user can predict what the next message costs.*

## 4. What to learn from others

**The bar for feel on a phone** is the phone's own Messages and Notes apps: immediate, quiet, never in the way.

**T3 Chat** is the benchmark for multi-model chat.

- **Match:** opens straight into a ready text box, near-instant switching between chats, drafts that survive, edits that keep earlier versions, good actions on code and tables.
- **Beat:** 48 models in a picker, where three from one provider share the same description. Cost shown as `$$$` and usage as a bar with no number. Branches that appear as duplicate titles. Models that can only be compared by retrying one at a time. Search that looks only at titles.
- **Do not imitate its look:** plum and pink palette, notched top-right corner, translucent composer tray, "How can I help you?" greeting with suggestion pills.

## 5. Words and objects

Use these names consistently in the interface.

| Name | Meaning |
|---|---|
| **Project** | A folder with its own instructions, files and threads |
| **Thread** | One conversation |
| **Branch** | An alternative path inside a thread |
| **Answer** | One model's response |
| **Compare** | The same message sent to two, three or four models |
| **Combine** | A new answer built from compared ones |
| **Output** | Something worth keeping: a document, code file, table or diagram, with versions |
| **Source** | A file or page the model can use |
| **Memory** | A fact you asked Prism to remember |
| **Receipt** | What an answer cost and why that model was used |
| **Temporary thread** | A thread that is never saved |

**Modes:** Auto (default), Fast, Balanced, Deep. Choosing a specific model is always possible, one step deeper.

**How paying works:** a plan includes a monthly allowance in dollars, $12 in our examples, which resets each month. People can also add credit, which never expires. Show one total, with the split one tap away. Fast is cheap but not free. Amounts below one cent show as "under $0.01".

## 6. Structure

### Phone

```
 HOME                      THREAD
┌──────────────────┐      ┌──────────────────┐
│ Prism          ◯ │      │ ‹  Title       ⋯ │
│                  │      │                  │
│ Continue ...     │      │     Your message │
│                  │      │                  │
│ Pinned           │  →   │ Answer           │
│ Projects         │      │ ...              │
│ Recent           │      │                  │
│ ...              │      │ Model · why · $  │
│┌────────────────┐│      │┌────────────────┐│
││ Ask anything   ││      ││ Reply          ││
││ +  Auto   mic ↑││      ││ +  Auto   mic ↑││
│└────────────────┘│      │└────────────────┘│
│        ⌕ Search  │      │                  │
└──────────────────┘      └──────────────────┘
```

Our starting proposal:

- **Two levels only:** Home and Thread. Going back uses the platform's own gesture. There is no tab bar and no side drawer, because a drawer swipe fights with going back and with scrolling code.
- **The composer sits at the bottom of Home.** Typing there starts a new thread, so the app is ready the moment it opens.
- **Reach:** search and the list of models in Compare must be usable from the lower half of the screen, even if they also appear at the top.
- **Everything else is a sheet** that rises from the bottom: model picker, receipt, what the model saw, branches, sources. Outputs and search open full screen.
- Projects live in Home, as a section.

### Web

Three areas: a sidebar with the same content as Home, the thread, and a side panel that is closed until asked for. The panel shows one thing at a time: what the model saw, an output, a source or branches. The app must feel complete with the sidebar hidden.

These show relationships, not style. If you find a better arrangement, propose it and explain why.

## 7. Screens

For every screen, design the phone first, then the web version.

**Priority A: design these first, in every state, light and dark.**

### A1. Home

- Recent threads with the composer ready at the bottom. The keyboard stays closed until the box is tapped. A setting opens it straight away.
- **Continue row:** if a thread was used on the computer within the last hour, show it once at the top, for example "Continue: Usage-based vs seat pricing, on your computer 4 min ago".
- **Thread row states:** answering, finished but not read, failed, has a draft, waiting to send. People often leave while an answer is running, so they should see at a glance when it's done.
- **Edit** beside Recent lets people select several threads and pin, archive, move or delete them.
- Swipe a row to pin or archive. Long-press for the full menu: rename, move to project, pin, archive, delete. Delete takes effect at once and offers Undo.
- Account and remaining balance are one tap away, at the top.
- A quiet switch starts a **temporary thread**, which looks clearly different throughout. Leaving it deletes it, with Undo for 10 seconds. So does an hour without use. Locking the phone or switching apps doesn't. The screen says so.
- Empty version: one sentence on what Prism does and three example tasks that show off comparing, files and outputs.
- **Web:** this is the sidebar, and the main area shows the same ready composer with up to three recent threads.

### A2. Thread

The most important screen. Spend the most time here.

- **Your messages** are visually lighter than answers.
- **Answers** sit directly on the page, not in bubbles, using the full width of the phone with comfortable margins. On the web, about 65–75 characters a line.
- **Sending** moves your message near the top, and the answer grows below it. **The page never scrolls by itself.** A small button jumps to the latest text.
- **Answer footer:** one quiet line with the model, a short reason and the cost. For example: *Claude Sonnet 5.5 · long contract, needs careful reading · $0.02*. Tapping it opens the receipt. If the user picked the model, the reason reads "You chose it". On a phone, decide what shortens first and never cut the cost.
- **Actions:** copy, compare and a menu stay visible under each answer. The menu holds retry, branch, save as output, share and **report**. Long-pressing an answer selects text, as everywhere else on the phone.
- **Report** must be reachable in two taps on every answer. Google Play requires it.
- **Compare** on an existing answer opens the model picker with the last-used set selected. The existing answer is reused, so only the new ones cost money.
- **While answering:** text flows in steadily, with Stop where Send was. If the model is searching or using a tool, show one plain line such as "Reading 3 pages", which can be expanded.
- **Reasoning** is collapsed to one line with its duration.
- **Sources** appear as small numbered markers that are easy to hit with a thumb. Tapping one previews the passage. Opening it shows that page's text with the passage highlighted.
- **Remember:** selecting text in any message offers Remember, with a small editable note before it's saved.
- **Branch points** show a small marker such as "2 of 3" where the thread splits.
- **Code and tables** scroll sideways inside their own area without triggering the back gesture. Both open full screen, where the phone can be turned sideways. Tables keep their first column in view.

### A3. Composer

Design it as a component with all its states, on both phones and the web.

- One line at rest. It grows to about 40% of the visible height, then scrolls inside. A button expands it to full screen for long writing.
- **Add (+)** opens a sheet: camera, photos, files, and sources from this project.
- **Mode** shows Auto by default, or the chosen model.
- **Dictate:** tap to start and tap to stop. Words appear as they are spoken and can be edited before sending.
- **Return adds a new line on phones.** Send is always a button. On the web, Enter sends.
- Attached sources show as chips with name, size and progress. A long paste turns into a chip.
- `@` mentions a project, source or output.
- **Live estimate,** for example "about $0.02", with the maximum one tap away ("up to $0.06"). It stays quiet until the message is unusually expensive.
- **States:** empty, typing, expanded, dictating, uploading, upload failed, offline, low balance, over limit, answering, editing an old message, comparing, temporary thread, draft from another device.

### A4. Compare

The hardest thing to do well on a phone, and the best reason to choose Prism.

- Two to four answers, all starting together. Each shows model, time and cost.
- **On the phone:** a compact row within thumb reach shows each model and its state: waiting, writing, done or failed. While they write, show the first one that started, readable at full width. When all are finished, **Differences** appears and becomes the first thing to read. After two, "Show differences now" is available. Tapping a model shows its full answer. Each answer remembers its own scroll position. Never rely on swiping back and forth to compare.
- **On the web:** side by side, as long as every column is at least 360 px wide. Otherwise use the phone layout.

**Differences** is the signature moment of the product, so make it memorable.

- It is a short list of topics where the answers disagree, usually two to five. Each topic shows every model's position in a few words, plus one quoted passage.
- Tapping a position opens that answer at that passage, highlighted, with an obvious way back.
- It is made once, by a small, fast model, when every answer has finished, failed or been stopped. It takes a few seconds and costs under $0.01. If it was asked for early, a later answer appears as "Add Gemini 4 Carbon, under $0.01". The list never changes while it's being read.
- States: waiting for answers, working, ready, "These answers agree", and failed (the answers stay fully usable).

**Choosing**

- **Keep this** sits within thumb reach for the answer on screen. **Combine** sits with Differences and shows its model and estimate, such as "Combine with Sonnet 5.5, about $0.04".
- **Keep this** makes that answer the main path. If others are still writing, they stop, and their partial text is saved as branches.
- **Combine** writes a new answer that says where the models disagreed and links each point to its source answer. It becomes the main path.
- **Typing a follow-up without choosing** keeps the selected answer. The composer says which one, for example "Replying to Sonnet 5.5".
- Afterwards the view folds back into a normal thread, and the rest remain as branches.

Design for uneven results: one finished, one writing, one failed.

### A5. Model picker

- A sheet that opens at half height with Auto, Fast, Balanced and Deep, each with one line of explanation. Choosing one closes it.
- Pulling it up, or tapping **All models**, shows a searchable list. Each row says what the model is best for, in words that don't repeat, and a typical price per answer.
- Favourites, filters (images, PDFs, web, private), and a switch to compare several.
- The same component everywhere a model can be chosen. On the web it opens in place and works fully by keyboard.

### A6. Search

- One box for everything: threads, messages, outputs, sources and, on the web, actions.
- Results show the matching sentence with the match highlighted, plus project and date. Tapping one opens the thread at that exact passage.
- Suggested filters appear as chips: project, has code, has file, last month. On the web they can be typed, such as `in:pricing`.
- Recent searches before typing. Results update with every letter.

### A7. First run

From opening the app to a first answer in under a minute.

1. **Welcome:** one sentence and a way in. No carousel.
2. **Sign in:** Apple, Google or an email code. Under the buttons: "By continuing you confirm you are 18 or over and accept the Terms."
3. **Permission to use AI companies:** one honest screen saying which companies receive messages, what is sent and what isn't. It has a clear yes, a link to details, and no pre-ticked boxes. Both stores expect this. Make it build trust, not feel like legal text. The first use of a company added later asks once more.
4. **Home**, ready to type, with starter credit shown ($1 in our examples). When it runs out, show Plans and credit.

Ask for notifications only later, after the first answer long enough to leave. Say what they're for: "Know when an answer is ready".

**Priority B**

| Screen | Must do |
|---|---|
| **B1. What the model saw** | List instructions, sources with pages, memories and messages used, each with its share of the total. Let the user remove an item and retry. Say clearly when older messages were summarised |
| **B2. Receipt** | Model, reason, time, cost breakdown, and a button to retry with another model |
| **B3. Output** | Read and edit, versions with differences, ask for a change to selected text, export or share |
| **B4. Branches** | A simple map of the thread. Name, open and delete branches |
| **B5. Project** | Instructions, sources, threads, outputs, default mode |
| **B6. Usage** | Money left, what used it, forecast for the month, limits. Calm, not alarming |
| **B7. Memory** | Everything remembered, where it came from, edit, delete, turn off |
| **B8. Source** | The page's text with the cited passage highlighted, a way to search inside it, and a link to the original file |
| **B9. Share into Prism** | A small sheet inside another app: the shared item, a text box, mode and Send. Then it confirms and gets out of the way. States: ready, uploading, sent, saved to send later (offline), low balance, upload failed. If signed out or permission isn't given yet: "Open Prism to finish setting up". Say "Sent" only when the server has it |
| **B10. Notification** | The thread title and "Your answer is ready", "Your comparison is ready" or "Your answer stopped early". Also "Not sent yet. Open Prism to send it." Tapping opens the right place. Never used for marketing |
| **B11. Report an answer** | A short reason, an optional note, exactly what will be sent, and a thank-you that says what happens next |
| **B12. Plans and credit** | Price, period, renewal and how to cancel, all visible without scrolling or extra taps. A visible close button. Restore purchases. No countdowns or tricks |
| **B13. Settings and account** | Appearance, text size, notifications, plan, devices signed in, export, contact us, and **Delete account** in plain sight. **Privacy** lists every AI company with a switch; with all off, reading still works. Also: own keys, shared links, recently recovered text, app lock (Face ID or fingerprint), and private mode, which uses only companies that keep nothing |
| **B14. Tablet and foldable** | Home and Thread side by side. Folding or turning the device keeps your place |

**Priority C: needed for launch.**

Web sign-in and checkout, web account-deletion page, import, shared thread (public, read-only, with Report), update-required screen, empty and error pages, app icon and launch screen, store listing images, marketing home page.

## 8. Main flows

Show each as a connected sequence, on the phone first.

1. **Quick question.** Open the app → type → Send → read → copy. One hand.
2. **Second opinion.** Read an answer → Compare → pick two other models → see the differences → keep one.
3. **Ask and leave.** Ask something hard → lock the phone → notification → open → read from the beginning of the answer.
4. **Phone to computer.** Ask on the phone → sit down → the same thread is waiting on the web, still writing → carry on typing.
5. **Share a file.** Reading a PDF elsewhere → Share → Prism → ask → later, read the answer and check a source.
6. **Find it again.** Search → type a half-remembered phrase → land on the passage.
7. **Keep it.** Save an answer as an output → ask for a change to one paragraph → compare versions → share.
8. **Recover.** Signal drops mid-answer → keep reading → signal returns → the text catches up, with no scary message.

## 9. The details that decide it

These are what people feel without being able to name. Treat each as a requirement.

| Moment | What should happen |
|---|---|
| Opening the app | The first frame already looks like Home. No logo screen that fades, no empty flash, no list that jumps |
| Opening the keyboard | The composer moves with it exactly. What you were reading stays in view |
| Closing the keyboard | Drag down and it follows the finger |
| Text streaming | Steady, at a calm pace. The line you're reading never moves |
| Returning after an hour | Same thread, same line, same half-typed message |
| Returning from a notification | The title and your question show at once, then the start of the answer. If it isn't on the phone yet, say nothing for two seconds, then one quiet line |
| Long answers | A light way to jump between headings |
| Selecting text | The system's own handles and menu. One tap copies a code block |
| A slow network | Say nothing for two seconds. Then one quiet line |
| Waiting to send | Marked as waiting, not sent. It goes by itself within 10 minutes. After that, Prism asks: "Still want to send this?" with Send, Edit and Delete |
| A draft started elsewhere | Offered, never forced over what you're typing |
| Reading on one device | The unread dot clears on the other. A notification already on a phone stays until the app opens there |
| Low Power Mode or an old phone | Simpler effects, same layout |
| Very large text | Nothing is cut off. Rows stack instead of squeezing |
| Copying | A small confirmation in place, not a banner over the text |
| Errors | Beside what failed, saying what to do next |

## 10. Touch and haptics

**Every gesture has a visible button that does the same thing.**

| Gesture | Does |
|---|---|
| Swipe back | Uses the platform's own gesture. On recent iPhones it works across the whole screen, so sideways-scrolling code and tables must take priority while they can still scroll |
| Long-press an answer | Selects text with the system's handles |
| Long-press your own message or a row in Home | Opens its menu |
| Swipe a row in Home | Pin or archive |
| Drag a sheet | Changes its height or closes it. A quick flick is enough |
| Pull down on a thread | Puts the keyboard away |

**Back does one thing at a time,** on both platforms: close the keyboard, close the sheet, leave full-screen writing, return from a passage to Differences, leave Compare, then go Home.

**Haptics,** used rarely and always at the same instant as the visual change:

- A light tap when a sheet settles at a new height, and when you choose **Keep this**.
- A selection tick when moving between models in Compare.
- Success when a combined answer is ready while you're watching. Error when something fails.
- **Never** while text streams, while scrolling, or for an ordinary tap.

## 11. Visual direction

**Chosen on 17 December 2026: Strands.** Where Prism holds more than one answer, it draws one line for each. Lines that stay together agree, and lines that split don't. Steps 1 and 2 of section 19 are done. The files are in `design/`.

**The feeling:** a well-lit desk. Calm, precise, warm enough to spend the day in. Confidence comes from typography, spacing and proportion, not decoration.

**Personality:** sharp, generous, honest. Never cute. Never a science-fiction control room.

- **Type does most of the work.** Choose a text face that stays comfortable for long reading on a phone and still works at small interface sizes, plus a monospace with clear character shapes. Both need licences for web **and** app use. Body text on phones is at least 16 px. Show long answers with headings, lists, tables, code and maths.
- **Readable outdoors.** Check both themes at low and full brightness.
- **Colour has jobs.** Use a neutral base, plus one accent reserved for the main action and current selection. Add one quiet second colour for branches and comparison. Use status colours only for status.
- **Models need identity without noise.** Use small, consistent marks **of our own design, with names in plain text. Don't use provider logos**, because store trademark rules make that a risk. Comparing four models must not look like four brands arguing.
- **Depth means something.** Only things that truly float, such as menus, dialogs and sheets, look raised.
- **Light and dark are equals.** Design both deliberately.
- **Density:** comfortable by default, with a compact option.

**Avoid:** purple-to-blue gradients, sparkle icons for AI, glowing borders, glass effects everywhere, cards inside cards, everything fully rounded, grey text too faint to read, robot or brain imagery, and cream backgrounds with serif headlines and rust accents.

**Must be buildable natively.** The phone app is React Native, so don't depend on effects that only exist in CSS. Blur is expensive on cheap Android phones: use it in at most one place, with a solid version.

**Find one signature idea** that makes Prism recognisable from a cropped phone screenshot. The way comparison and differences look is the strongest candidate.

## 12. Motion

- Motion explains where things came from. If it has no purpose, leave it out.
- **Anything a finger moves** follows it exactly, can be caught mid-way, and carries on at the speed of the flick.
- **System sheets, menus and screen changes keep their own motion.** The values below apply only to parts we draw. Where we need a spring, use about 0.3 s with no bounce, or a slight one after a flick.
- Buttons respond the moment they're touched, with a slight scale to 0.97.
- Menus and popovers: 125–200 ms. Panels on the web: 200–300 ms. Exits are faster than entrances.
- Ease out for things appearing, ease in-out for things moving. Don't use ease-in.
- Actions triggered from the keyboard have **no animation**.
- Streaming text doesn't bounce, shimmer or move what's being read.
- With reduced motion turned on, replace movement with short fades.

Spend the one rich animation on Differences: several answers resolving into what they disagree about.

## 13. Accessibility

- WCAG 2.2 AA. Text contrast at least 4.5:1, and interface parts at least 3:1, in both themes.
- Touch targets at least 44 × 44 pt on iPhone and 48 × 48 dp on Android, with space between them.
- **Text size follows the phone's setting.** Show Home, Thread, Composer and Compare at 200%.
- VoiceOver and TalkBack: specify reading order, labels and custom actions for Thread, Compare and Differences. Nothing is available only by gesture.
- Never rely on colour alone, especially in differences and status.
- Focus is always visible and designed, not the browser default. The web works at 200% zoom and 320 px wide.
- Streaming answers are announced politely, not word by word.

## 14. Sizes and platforms

**Design at:** 393 × 852 (iPhone), 412 × 915 (Android) and 1440 wide (web). **Check at:** 360 × 800 (small Android), 320 px (web), and one foldable and one tablet size.

| | iPhone | Android |
|---|---|---|
| Back | Edge swipe and a back button | System back from either edge, with its preview animation |
| Menus, sheets, share | System style | System style |
| Screen edges | Content runs under the status bar and home indicator, with controls clear of them | Same, for both gesture and three-button navigation |
| Type | Same brand typeface, scaled by the system | Same |
| Icon | Light, dark and tinted versions | Adaptive and single-colour versions |

Don't make the Android app look like an iPhone app. Layout, type, colour and voice are shared. System behaviour isn't.

On the web, below about 1100 px the side panel covers the thread. Below about 760 px the web app uses the phone layout.

## 15. Keyboard on the web

| Action | Key |
|---|---|
| Search and commands | `⌘K` |
| New thread | `⌘⇧O` |
| Choose mode or model | `⌘/` |
| Send / new line | `Enter` / `⇧Enter` |
| Send to compare | `⌘Enter` |
| Show or hide sidebar | `⌘B` (bold when editing an output) |
| Stop answering | `⌘.` or `Esc` |
| Leave the text box and select the last answer | `Esc` |
| Return to the text box | `Enter` |
| Move between messages | `J` / `K` |
| On a selected message: copy, compare, edit, retry, branch | `C` `M` `E` `R` `B` |
| On a selected answer: what the model saw | `I` |

- **`Esc` does one thing at a time, in this order:** close the top menu or dialog, cancel an edit, stop the answer, then move to the last answer.
- **Letter keys work only while a message is selected**, and people can turn them off.
- **`⌘Enter`** uses the last comparison set, or opens the picker if there isn't one yet.
- Show shortcuts in menus and tooltips. On Windows and Linux, `⌘` is `Ctrl`. Every action also needs a visible control.

## 16. Writing

Plain, short and specific. Name what happened and what to do next. No exclamation marks, no "Oops", no apologies, no pretending to be a person. Write for a phone: the first three words carry the meaning.

| Moment | Write | Not |
|---|---|---|
| Auto's reason | "Long contract, needs careful reading" | "Optimised for your query" |
| Model unavailable | "Opus was unavailable. Sonnet answered instead." | "Something went wrong" |
| Offline | "You're offline. This will send when you reconnect." | "Network error" |
| Stopped early | "This answer stopped early. Continue?" | "Generation failed" |
| Low balance | "This would cost about $0.40 and you have $0.15 left. Fast would cost about $0.01." | "Insufficient credits" |
| Balance ran out mid-answer | "This answer stopped because your balance ran out. Add credit to continue." | "Payment required" |
| Over limit | "You've used this month's $12. Add credit, use your own key, or wait until 1 January." | "Limit exceeded" |
| Temporary thread | "Not saved to your account, not searchable and not added to memory. Leaving deletes it. So does an hour without use." | "Temporary chat" |
| Empty search | "No messages contain 'tariff model'. Try fewer words." | "No results" |
| Notification | "Usage-based vs seat pricing: your answer is ready" | "Come see what Prism found!" |
| Draft elsewhere | "You started a draft on your computer. Use it?" | "Sync conflict" |
| Delete account | "This deletes your threads, files and memory for good. Your App Store plan must be cancelled separately." | "Are you sure?" |

## 17. Sample content

Use this instead of filler text. Prices, times and people are invented.

**Projects:** Pricing research · Mobile app rewrite · Thesis, chapter 3 · Hiring

**Threads:** "Usage-based vs seat pricing" · "Why does the list re-render?" · "Summary of 12 interviews" · "Offer letter wording" · "Postgres index for date ranges"

**Main example thread, in Pricing research**

> **User:** Read the interview notes and tell me whether we should charge per seat or by usage. Be direct.
>
> **Source attached:** interviews.pdf, 22 pages
>
> **Answer:** Charge by usage, with a monthly minimum.
> - Nine of twelve people described their use as "bursty". Seat pricing would make quiet months feel wasted. [1]
> - Three finance leads said an unpredictable bill would stop the purchase. A minimum plus a cap addresses that. [2]
> - Nobody mentioned seats until asked. [3]
>
> The weak spot: all twelve are small companies. Check with two larger ones before you publish prices.
>
> *Claude Sonnet 5.5 · 22-page source, needs careful reading · $0.03*

**Compare example, same question.** The first answer is the one above, from Claude Sonnet 5.5 (9.4 s, $0.03).

> **GPT-6.2 Sol** (7.1 s, $0.04): Charge by usage and leave out a minimum for now.
> - Nine of twelve people said their use is bursty, so any fixed charge will feel unfair in a quiet month. [1]
> - A minimum is another thing to explain on a pricing page, and you have no evidence people would accept one.
> - Offer a spending cap instead. It answers the finance worry directly. [2]
>
> Revisit a minimum once you have three months of real bills.

> **Gemini 4 Carbon** (8.8 s, $0.03): Start with seats, then move to usage.
> - Three finance leads said an unpredictable bill would stop the purchase. They are the ones who sign. [2]
> - Seats are easy to budget and easy to explain while the product is new.
> - Bursty use is real, but people describe it as a habit, not as a reason they would refuse to pay. [1]
>
> Plan the change to usage for the second year, and say so early.

**Differences view for this example**

| Topic | Claude Sonnet 5.5 | GPT-6.2 Sol | Gemini 4 Carbon |
|---|---|---|---|
| Seats or usage first? | Usage: "Seat pricing would make quiet months feel wasted" | Usage: "any fixed charge will feel unfair" | Seats: "easy to budget and easy to explain" |
| Set a minimum? | Yes: "A minimum plus a cap addresses that" | No: "another thing to explain" | Not discussed |

**They agree on:** people's use is bursty, and finance leads fear surprise bills.

> **Combined answer:** Charge by usage with a spending cap, and test the minimum before you commit to it.
> - All three answers accept that use is bursty and that finance leads fear surprise bills.
> - They split on the minimum. Sonnet wants one for predictability, while Sol sees no evidence that customers would accept it.
> - Carbon prefers seats because finance leads sign the contract. A cap meets that concern without charging for quiet months.
>
> Next step: show two prices to the three finance leads, one with a minimum and one without.
>
> *Claude Sonnet 5.5 · combined from 3 answers · $0.04*

**Also test with:** a 60-character thread title, a 200-line code block, a 9-column table, a one-word answer, a 4,000-word answer, Arabic text, text size at 200%, a thread with 300 messages, and a new account with nothing in it.

## 18. States

Cover every state that applies to each A screen: empty, loading from the device, streaming, finished, stopped early, failed, offline, waiting to send, low balance, over limit, very long content, read-only, balance ran out mid-answer, question not allowed (kept, not charged, can be edited), answer stopped by the safety check (text hidden, reason shown), account blocked (reading and export still work, with a contact link), pressed, keyboard open, large text, and focus and hover on the web.

There should be almost no loading screens, because data is already on the device. Use a skeleton only when a new device is downloading history.

## 19. What to deliver

Work in this order and **stop for review after step 2**.

1. **Direction.** Two distinct visual directions, each shown on the phone Thread screen and the phone Differences screen with real content, in light and dark. Say which you recommend and why.
2. **Core.** The recommended direction applied to Home, Thread, Composer, Compare and Differences on the phone, with their main states, then Thread and Compare on the web.
3. **The rest of A**, in all states, plus B1, B2, B3, B8, B9, B10 and B11, which the flows need.
4. **Flows** 1–8 as a clickable phone prototype.
5. **The remaining B screens**, then **C screens**.
6. **Handoff.**

**Format:** working HTML and CSS, with phone screens shown at real size. We rebuild the phone screens natively, so write down every measurement, spring and gesture that a picture can't show.

**Handoff includes:**

- Design tokens named by purpose (such as `surface`, `text-muted`, `accent`), for both themes, as CSS variables for the web and as a plain JSON file for the phone. Cover colour, type, spacing, radius, shadow and motion.
- Components with every variant and state: button, icon button, input, chip, menu, dialog, sheet, toast, tabs, list row, message, answer footer, code block, table, citation, composer, model row, model state row, difference topic and cost label.
- Notes on what differs between iPhone, Android and web, reading order, touch areas and motion values.
- Fonts and icons with their licences for web and app use.

## 20. Ready when

- [ ] On the phone, the answer is the most prominent thing on the Thread screen.
- [ ] A first-time user can send a message without reading any instructions.
- [ ] Every flow works one-handed on a 393 px phone, and by keyboard alone on the web.
- [ ] Comparing three answers on a phone feels easier than reading them one by one.
- [ ] Cost and model reason are visible on every answer in a thread, and never distracting. Compare shows time and cost instead.
- [ ] The phone and web apps are clearly the same product, and each feels native to its device.
- [ ] Report, delete account, restore and cancel are easy to find.
- [ ] Light and dark both pass contrast checks, and nothing breaks at 200% text.
- [ ] Long titles, huge tables and 300-message threads don't break anything.
- [ ] Nobody would mistake it for T3 Chat, ChatGPT or Claude.

## 21. Out of scope

A fully mirrored right-to-left interface. Right-to-left text inside messages must still work.

Image generation, voice conversations, home screen widgets, Live Activities, team administration and agent marketplace. Don't add entry points or "coming soon" labels for them.

## 22. Where you have freedom

Layout proportions, navigation, typefaces, palette, icon style, how branches are drawn, how differences are shown, and the first-run experience are yours to decide. If a better idea conflicts with this brief, show both and explain the trade-off.

Fixed: phone first, the names in section 5, the principles in section 3, accessibility, the store requirements marked in sections 7 and 11, and cost shown in money.
