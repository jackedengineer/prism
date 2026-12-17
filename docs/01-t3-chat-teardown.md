# T3 Chat teardown

Tested 17 December 2026 in a desktop browser, signed out and then signed in on the Free plan.

## The short version

T3 Chat is a fast, well-finished front end to about 48 current AI models. It solved "I don't want five subscriptions". It has not solved what comes next: which model to use, what the model was shown, what the answer cost, and how to find and reuse the answer later.

Its biggest openings, in order:

1. **Past work is hard to find.** Search matched thread titles only. Two words that were in the messages of an open thread returned nothing.
2. **Choosing a model is left to the user.** Three of the five current Anthropic models carry the same description, word for word.
3. **Cost is hidden.** Usage is a bar with no number on it, and paid plan cards say "Price shown at checkout."
4. **Models can't be compared in chat.** You retry one model at a time through a two-level menu.
5. **Nothing works offline.** The signed-in app kept no message database on the device.

## How this was tested

- Hands-on use at 1440, 1280 and 390 px wide, in light and dark themes.
- Three prompts sent to one model (Kimi K2.5), plus one edit and one branch that each triggered a new answer.
- Timings come from a script running in the page. They are small samples from one machine and one network, so read them as indicative.
- **Not tested, because the Free plan locks them:** web search, attachments, bring-your-own-key, reasoning mode and image generation.
- **Not tested, by choice:** creating a public share link, buying a plan.
- **Not found:** an iPhone app or a Google Play listing. T3 Chat's public feedback board mentions a bug in an Android app, so one exists or is being tested. I haven't used it.

## Feature map

| Area | What exists | Notes |
|---|---|---|
| Models | 48 current models from 12 providers, plus collapsed "legacy" groups | 7 of the 48 were usable on Free |
| Model picker | Search, favourites, provider rail, 7 capability filters, detail card with benchmark score and knowledge cutoff | Cost shown as `$` symbols |
| Composer | Model, reasoning level, web search, attach | Collapses to a `+` menu on mobile |
| Messages | Copy, branch, retry, edit; retry and branch can switch model | Edits keep earlier versions with a `2/2` pager |
| Rendering | Code, tables, maths, Mermaid diagrams | Tables and diagrams can be copied, downloaded and expanded |
| Skills | The app loaded a "diagram skill" by itself before answering | No setting for it was found |
| Threads | Pin, rename, regenerate title, export, archive, delete, share | Grouped by date only. No folders or projects found |
| Profiles | Separate threads and settings per profile | The closest thing to projects |
| Temporary chat | One toggle | The screen doesn't say what "temporary" means |
| Command palette | `⌘K`: navigation, profiles, settings, thread search | 7 configurable shortcuts in total |
| Canvas | Separate image studio: 6 current models, aspect ratio, up to 4K, transparent background, reference images | Paid only |
| Customisation | Name, role, traits, 3,000-character notes, fonts (including dyslexia-friendly), density, "Boring" theme, stats for nerds | Generous and well considered |
| Data | Import from ChatGPT, attachment manager, shared-thread manager | Good hygiene |
| Deep links | `/new?q=…&model=…&search=…` | The FAQ says `q` is sent as the first message |

## Measurements

| What | Result | Samples |
|---|---|---|
| First paint, returning visit | 572 ms | 1 |
| Press Enter → your own message appears, existing thread | 547 ms | 1 |
| Press Enter → your own message appears, new thread | 1,148 and 1,257 ms | 2 |
| Switch to another thread, first time | 387 ms | 1 |
| Switch to another thread, already loaded | 69–90 ms | 5 |
| Code and assets loaded, uncompressed | 4.4 MB | 1 |
| Message database on the device | None: no IndexedDB, no service worker, no cache storage | 1 |
| Controls smaller than 44 px on a phone-size screen | 27 | 1 |

Switching between loaded threads is excellent. Sending a message is the surprise: the app appears to wait for a round trip before showing you your own words.

## What T3 Chat gets right

Match these. They are the entry ticket.

- The app opens straight into a ready text box.
- Warm thread switching feels instant.
- Edits never destroy the earlier version.
- Unsent drafts survive switching threads and reloading.
- Code, tables and diagrams have useful built-in actions.
- Capability filters and the model detail card are clear.
- Accessibility-minded fonts and density settings are offered.
- Reserve-then-settle metering is sound engineering. The weakness is how it is shown.

## Design language

- **Mood:** plum and pink, soft and slightly playful. Recognisable at a glance.
- **Type:** Proxima Vara for text and Berkeley Mono for code. 16/24 body, 14/20 interface, 30/36 semibold greeting.
- **Shape:** 8 px base radius, 20 px around the composer, full pills for suggestions, and a signature notch cut into the top-right corner.
- **Depth:** translucent composer with a 16 px blur over the scrolling thread.
- **Motion:** mostly 150 ms colour changes.
- **Layout:** 256 px sidebar, 768 px centred column.

| Token | Dark | Light |
|---|---|---|
| Chat background | `#1f1a24` | `#fdf7fd` |
| Text | `#f9f8fb` | `#501854` |
| Primary | `#a3004c` | `#e33f86` |
| Popover | `#100a0e` | `#ffffff` |
| Focus ring | `#db2777` | `#db2777` |

Body text contrast is strong: 16.1:1 dark, 12.4:1 light. White on the light theme's primary pink is 3.95:1, below the 4.5:1 minimum for small text.

**We should not copy this look.** It is their brand. The existence of a "Boring Theme" switch ("If you think the pink is too much") also shows it divides people.

## Problems worth beating

### High impact

| Finding | Why it matters | Our answer |
|---|---|---|
| Search missed "quadratic" and "debounce", both inside a thread's messages. The first was tried while that thread was open | Old answers are effectively lost | Search every message on the device |
| 48 current models, with near-identical descriptions | The main decision has no help attached | An automatic choice that explains itself |
| No side-by-side comparison in chat | Comparing means repeated retries | One keystroke to ask several models |
| Usage bar has no number, unit or per-message cost | Users can't plan; reviewers call it opaque | Estimate before sending, receipt after |
| Nothing shows what the model was given | Long threads fail in ways users can't diagnose | A panel listing everything the model saw |
| No message store on the device | No offline use, and a wait on every cold load | Device-first storage |

### Medium impact

| Finding | Our answer |
|---|---|
| Branching makes a second thread with an identical title in a flat list | Branches live inside one thread and can be named |
| Branching from a prompt re-runs the model at once, spending usage with no warning | Branch first; run only when asked |
| Editing a message renames the thread automatically | Never rename a thread after the user has seen it without asking |
| Clicking Edit doesn't put the cursor in the text field | Focus it, cursor at the end |
| Retry → switch model is a two-level menu of 12 providers with no search | Reuse the main model picker everywhere |
| On phone width, two copy buttons overlap on diagrams | One action bar per block |
| Diagrams use a default green theme and a different font | Diagrams inherit our colours and type |
| A link can send a prompt on the user's behalf (documented, not tested) | Links fill the box; the user presses send |

### Accessibility

- 24 interactive elements sit inside other interactive elements, mainly pin and archive buttons inside thread links. Screen readers and keyboards handle that poorly.
- The only top-level heading is "Chat messages", not the thread title.
- The previous/next version arrows are 20 × 24 px.

## What users say

Evidence here is thin, so treat it as a hint.

- Trustpilot shows 3.5/5 from only 7 reviews, one of which is about a hair dryer. The 2025 reviews praise speed and price. A March 2026 review objects to the opaque usage meter, and an April 2026 review reports trouble cancelling. ([Trustpilot](https://ca.trustpilot.com/review/t3.chat))
- Their public board includes requests for better search, longer custom instructions, a file library, a "recommended" model tab, and the model's search queries shown in place. Vote counts could not be read reliably. ([Feedback board](https://feedback.t3.chat))
- One post says two messages with five web searches used over 75% of a limit window. The team replied that raw model cost drives this. ([Post](https://feedback.t3.chat/p/t3-feels-nerfed-now))

## Pricing

- Free, Pro and Premier. Pro is $8 a month, as shown in the app. Premier is reported at $50. ([Toolfolio, October 2026](https://toolfolio.com/articles/is-t3-chat-free-pricing-usage-limits-and-models-explained))
- Usage draws from a "Base" allowance that refills every 4 hours, then a monthly "Burst overage". ([FAQ](https://t3.chat/faq))
- The founder has put the $8 plan at roughly $0.40 of model cost per 4-hour window plus $4 of overage. ([Post on X](https://x.com/theo/status/2037657053670637775))

The lesson: a cheap flat price forces limits, and hidden limits cost trust.

## Where the competition already is

A longer feature list will not win. [LibreChat](https://www.librechat.ai/docs/features) already lists conversation forking, agents, artifacts, projects, message search, memory and resumable answers. [Open WebUI](https://docs.openwebui.com/features) lists side-by-side models, folders, knowledge, memory and a model router. [Raycast](https://www.raycast.com/core-features/ai) sells multi-model AI with local-first storage for $16 a month.

Most of these features exist somewhere. What I did not find is one product that makes them feel like a single, quick, obvious tool. That is the gap to aim at.
