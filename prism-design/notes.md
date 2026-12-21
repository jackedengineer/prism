# Prism: design notes

Open `index.html` for every phone screen, `prototype.html` to hold it in your hand, and `web.html` for the web app. Values live in `tokens.css` and `tokens.json`. `directions.html` is a record: Strands was approved and direction B is closed.

## The idea

**Strands.** Where Prism holds more than one answer, it draws one line for each. Lines that leave together agree. Lines that part don't. A dashed line means that answer doesn't discuss it.

The same drawing marks a comparison, a branch in a thread, the state of each answer in the Compare row, and where each point of a combined answer came from. Nothing else uses it. In the second batch it appears once, on the Welcome screen, and there it is a real comparison of three answers.

## Decisions

| Decision | Why |
|---|---|
| Differences groups by position, not by model | The reader asks "what are my choices?", not "what did each one say?" |
| Tapping a quote opens that answer at the passage, with the topic pinned | Switching models then shows the same topic in the next answer |
| Waiting shows each answer's first line, not a spinner | Useful at once, and the lines regroup when the result is ready |
| Differences opens by itself only if you haven't touched anything | Otherwise it would pull away text you're reading |
| The first sentence of an answer is larger | It is usually the answer |
| Yellow means "chosen" or "do this". Blue means comparison and branches | Two jobs, two colours. Red and amber are only for status |
| One model sheet everywhere: mode, retry and compare | One thing to learn. Only the button at the bottom changes |
| In the model sheet, search and filters sit at the bottom | Next to the thumb and the keyboard. The list above is what moves |
| Search has no top bar | The way out sits beside the box, so results get the height |
| The receipt repeats what you were told before you sent | It is the one place where the estimate and the price can be compared |
| "What the model saw" shows shares, and leaving something out changes the next answer only | Nothing is deleted, so it is safe to try |
| A change to an output is shown before it is taken, with a line through the old and a line under the new | Never depends on colour |
| A long file name is shortened in the middle | The end tells versions apart |
| The arrow on screen leaves the screen. The phone's own Back undoes one thing at a time | Tapping an arrow and only losing the keyboard feels broken |

### Web Compare, when neighbours agree

Every column now carries its own position word, so each one makes sense alone. Columns that share a position are joined by a thread that hangs between their strands. If it has to pass a column that disagrees, it passes over that strand with a gap. At "They agree" all strands join, then part again for the answers below.

## Money

One rule: **the estimate, the receipt and the balance come from the same number**, and the reason names only what was sent.

- Sample prices live in `PRICE` in `prism.js`, per model and per kind of message: with the PDF, follow-up, or short. The composer, the picker, the receipt, the report and the balance all read it.
- Below a cent it always says "under $0.01". The receipt shows its parts to a tenth of a cent so they add up.
- Asking about the PDF costs $0.03. Comparing costs the missing answers only, $0.07 more. Combining costs $0.04, which is what its button says. Differences cost under $0.01 and say so.
- A stopped answer costs what arrived. A failed one costs nothing.
- Allowance is used before added credit, which never expires.
- If the price turns out higher than the estimate, the receipt says both numbers.

Sample answers appear only for the question they answer. Anything else gets a stand-in that says it is one.

## First run and permission for AI companies

1. Welcome: one sentence and one button.
2. Sign in: Apple, Google or an email code. The 18+ and terms line is under the buttons. **In the app these must be Apple's and Google's own buttons**, with their logos and rules. Here they are plain.
3. Which AI companies can answer you? Every company by name, every switch off. The button says exactly what a tap agrees to: "Allow all three", or "Allow Google" once you choose one. What is sent, what is never sent and the training rule are on the screen, not behind a link, and **the buttons come after them in the same scroll**, so nobody can agree without passing them. At normal text size everything fits at once, at 360 wide too. The sheet that asks about one company later works the same way. One tap shows how each company treats messages.
4. Home with $1 of starter credit.

**A no is respected.** "Not now", swiping away and going back all mean no. Prism still opens, with three finished examples to read. You can write a draft and it is kept. The only reminder is one line above the composer. It asks again when you choose a company you haven't allowed, and then only about that one.

Auto chooses only among allowed companies. Notifications are asked about once, under the first answer long enough to leave, and the phone's own question comes only after "Notify me".

**Must come from the contracts before this ships:** "Up to 30 days, to look for abuse", "Their terms with us rule out training on what you send", and the list of companies. These are sample wording.

## Reporting

Two taps from any answer: More, Report. Choosing a reason moves on by itself. The note is optional. The screen shows the exact text that will be sent and what won't be. The thank-you promises a reply within 24 hours, so somebody has to be there to keep it.

## Android

Type, colour, wording and layout are shared. How the phone behaves isn't.

| | iPhone | Android |
|---|---|---|
| Top bar | 52, title 16 | 64, title 19 |
| Press | Shrinks to 97% | Colour spreads from the finger, nothing shrinks |
| Back | Swipe from the left, the screen follows | Predictive back from either edge, or three buttons. The system decides when it counts |
| Choosing threads | Edit, beside Recent. Done on the right | Edit, beside Recent, or a long press. A contextual bar with a close button and the count |
| Menus | System menu beside the button | Covers the button, icons first, small corners |
| Sheets | Close button, corners 18 | No close button, corners 28, a taller handle. Back, pulling down and a tap outside close it |
| Controls | Checkmark and iPhone switch | Radio buttons, square ticks, Material switch |
| Search | Cancel beside the box | Back arrow inside the box |
| Short messages | Rounded | Snackbar shape |
| Sign in | Apple first | Google first |
| Permission, text selection, share, keyboard | System | System |

In the app the handle of an Android sheet needs a "Close" action for TalkBack.

## Web

| Width | What happens |
|---|---|
| 1100 and up | Sidebar, thread, and a side panel that pushes. An open output is wider, so it pushes from 1280 |
| 760 to 1100 | The side panel covers |
| Below 760 | Phone layout. Panels fill the screen |

Compare shows columns only when each gets at least 360. Otherwise it uses the phone's Differences view, with the same row of models. Four answers need about 1500. All limits are in `em`, so larger browser text triggers them too. Spacing stays in `px` and text in `rem`: large text gets the room instead of the gaps.

The model picker and receipt open beside their button. Search is a command box: the same results as the phone, plus commands, plus typed filters such as `in:pricing` and `has:code`. Controls that aren't part of the product sit in a dashed "Prototype" strip.

| Key | Does |
|---|---|
| Cmd K | Search and commands |
| Cmd / | Model picker. Arrows move, typing searches |
| Cmd Shift O | New thread |
| Cmd B | Sidebar, or bold while editing an output |
| Enter, Shift Enter | Send, new line |
| Cmd Enter | Send to several models, or compare this answer |
| Cmd . | Stop |
| Esc | One step: menu or dialog, selected words, panel, pinned topic, choosing threads, edit, running answer, then select the last answer |
| J, K | Next and previous message, once one is selected |
| C, M, R, B, I, E | Copy, Compare, Retry, Branch, What it saw, Edit message. Only on a selected message |
| Left, Right | Move between answers in Compare |

Anything opened by a key appears with no animation.

## Measurements

- Type: position 26/30, lead 23/29, heading 19/25, body 17/25, interface 16/22, second line 14/20, smallest 13/17. Position, lead and heading grow half as fast as the text setting.
- Page margin 20. Touch targets 44 on iPhone, 48 on Android, 36 with a mouse. Source numbers inside a sentence look smaller and have a larger hit area.
- Reading width 648. Side panel 380, or 544 for an output. Picker 416. Command box 640.
- Contrast, measured: lowest text pair in use 5.25:1 in light and 5.46:1 in dark. Lowest control outline 3.32:1. Strands 5.19:1 or better. Don't put muted text on the dark highlight: it is 3.60:1 and nothing does today.

**When the Compare row runs out of room** it gives up the price, then the small bars, then becomes one button that opens a list. The mockups switch at 115% and 150% text. The app should measure whether the labels fit.

## Motion

Springs are response in seconds and damping, where 1 doesn't overshoot. `tokens.json` has the same values for Reanimated.

| Moves | Value | Note |
|---|---|---|
| Sheet | 0.30, 1 | 0.86 after a flick, carrying the finger's speed |
| Screen in, screen out | 0.36 and 0.34, 1 | Prototype only. The app uses the native stack |
| Keyboard | 0.28, 1 | Prototype only. The app follows the real keyboard |
| Your message rising | 0.34, 1 | From the composer to near the top |
| Swiped row | 0.30, 0.9 | The next tap elsewhere only closes it |
| Strands regrouping | 420 ms, strong ease-in-out | Runs once per comparison |
| Press | 120 ms | |
| Web popover, panel | 180 ms, 240 ms | None from the keyboard |

A drag starts after 10 px and a long press after 480 ms. Every moving screen or sheet can be caught and turned round. The page never scrolls by itself while an answer arrives. **Reduced motion:** movement becomes a 180 ms fade and strands are drawn at once.

## Gestures and their visible buttons

| Gesture | Button |
|---|---|
| Swipe back | Back arrow |
| Swipe or long-press a row in Home | Edit, beside Recent: pin, archive, move, delete |
| Long-press your message | More under the answer, then Edit your message |
| Drag a sheet | Close button on iPhone, Back or a tap outside on Android |
| Pull the model sheet up | All models |

**Haptics:** light tap when a sheet settles at a new height and on Keep this. Selection tick between models and when ticking threads. Success when a combined answer arrives while you watch, and when a report is sent. Error when something fails.

## Screen readers

- **Thread:** title, then for each turn "You asked", your message, its file, then the answer. The answer's first line is a heading. Then the receipt as one sentence. Custom actions on the answer match its menu, Report included.
- **Differences:** the drawing is hidden. Each topic reads as a question and a sentence: "Seats or usage first? Usage: Sonnet and Sol. Seats: Carbon."
- **Web Compare:** a shared position is a heading once, with everyone who holds it. The repeats are for the eye only.
- **Model sheet:** one radio group per section, or checkboxes when comparing. Each row reads name, best use, price, then any warning.
- **Search:** results are announced as a count after typing stops. A match is marked, not only coloured.
- **What the model saw:** "interviews.pdf, 96%, all 22 pages. Leave out interviews.pdf, button."
- **Permission:** each company is a switch that reads "Anthropic, Claude models, off". The main button's name changes with the choice.
- **A change to an output:** read as "removed" and "added" groups.
- **While an answer arrives:** "Answering" once and "Answer ready" once. Never word by word.

## What CSS does here that React Native can't

- Strands are measured from the page. In the app: `react-native-svg`, positions from `onLayout`, drawing with an animated dash offset.
- Highlights that wrap across lines with rounded ends. Nested `Text` gives square ends on iPhone. Acceptable.
- Middle shortening of file names is built in there: `ellipsizeMode="middle"`.
- Even line breaks in headings, container queries, `:has()` and `color-mix()`: use measured width, state and fixed colours.
- Formulas use MathML. The app needs its own renderer.

## Fonts

Commissioner (text), Spline Sans Mono (code) and IBM Plex Sans Arabic, all under the SIL Open Font License 1.1, which allows shipping them inside the apps with the licence text. The mockups load them from Google Fonts. The apps and the web app should host their own copies.

## Hard cases

The group "Hard cases" in `index.html` uses real but unkind content: a 60-character title, a 60-character file name, a 412-page source beside a one-page one, Arabic in results, outputs and notifications, a price above its estimate, a long report. Arabic content follows its own direction. A mirrored interface is out of scope.

## Known limits

- At 200% text with the keyboard open, "Ask for a change" leaves no room for the document. The composer quotes the passage instead.
- Replying inside Compare at 200% text leaves only a line of the answer in view.
- Android is drawn by hand from Material's rules. It hasn't been on a device.

## Open questions

1. **Positions in a few words:** agreed to test on real comparisons before Differences is built.
2. **The contracts** behind the permission screen: keeping times, training, and the company list.
3. **Who answers reports** within 24 hours, weekends included?
4. **Web letter keys** need an off switch in Settings, a later step.
5. Model names other than the brief's, and all prices, are invented.

Not drawn yet: Projects, the Outputs list, Settings, Plans and credit, Library, Memory.
