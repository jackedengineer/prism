# ADR 0003: Real answers, straight from Anthropic

Status: accepted, 22 December 2026

## Context

Until now every answer was simulated. The owner chose to call Anthropic directly rather than through a router. This is the first time anything a person writes leaves our own systems, and the first time an answer costs money.

## Decisions

1. **The runner alone holds the key.** The API decides what may start and never talks to an AI company. The deploy tells the API which companies the runner has keys for (`AI_COMPANIES`), so an app never offers a model that can't answer. With no key, everything outside production falls back to the simulated model.
2. **The server decides which models exist.** It sends the list when a device connects, and the device keeps it for offline use. A model the installed app has never heard of is left out rather than shown without a name.
3. **No message goes to a company without a yes, checked on the server.** The apps ask at the moment something would be sent. The yes is a synced setting holding the date of the wording the person saw. New wording means asking again. The server checks it in the same transaction as the request, so permission taken back a moment earlier counts, whatever the app believed. The history of each yes and no is kept.
4. **One dollar per person per day.** The most an answer could cost is held when it starts and settled to the real cost when it ends. Without holding, answers started together would each see an untouched allowance. An answer whose cost never becomes known keeps its hold.
5. **We send the company's own cost figures into the receipt**, in whole millionths of a dollar, with our price list for each model. Stopped and cut-off answers are counted by us and shown as "about", because the company charges for them without reporting back.
6. **Refusals can be answered by another Claude model.** Anthropic does this on its side when asked (`fallbacks: "default"`), for Opus and Sonnet. The receipt then names the model that answered and says why.
7. **A declined answer keeps no text**, including what had already arrived, on the server and on screen.
8. **The company's error text never reaches a log, a person or Sentry.** It can quote the question. We keep the kind, the HTTP status and a short code, and write our own words.
9. **Thinking stays on, at medium effort.** Opus 5.6 and Sonnet 5.6 can't turn it off. Nothing arrives while they think, so the apps say "Thinking", and the stall timer counts the silent progress events.
10. **Reads on a device are always one transaction.** Browser tests of this step showed an answer's "finished" arriving on screen a moment before its text. A reply sent in that moment was attached to the question and left the answer out of what Claude read. The two reads now can't straddle a change.

## What the permission screen says, and where it comes from

Read on 22 December 2026. Check again before each public release.

| Line | Source |
|---|---|
| Training | [Commercial Terms](https://www.anthropic.com/legal/commercial-terms), section B, effective 17 June 2025: "Anthropic may not train models on Customer Content from Services." Feedback we choose to send Anthropic is separate (A.3); we send none |
| Kept | [Privacy Center](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data), 1 July 2026: API inputs and outputs deleted within 30 days, except where the law requires longer; flagged ones kept up to 2 years, and their safety scores up to 7. [Covered models](https://privacy.claude.com/en/articles/15425996-data-retention-practices-for-mythos-class-models), which include Opus 5.6: kept 30 days for safety work; people at Anthropic can read a conversation only through controlled access, for example when it is flagged |
| Sent, Never sent | Our own code: `apps/api/src/run/anthropic.ts` sends the thread's text and a fixed instruction with today's date. No name, email, account id or other thread |

We must also tell people that an AI is answering (Usage Policy) and not to rely on facts without checking (Commercial Terms, D.3): the line under the message box does both.

## Consequences

- Opus 5.6, the default, needs 30-day retention turned on for the workspace the key belongs to (Claude Console → Data controls). Without it, requests for Opus are refused and Verify settings says so.
- Each new company needs its own provider, its own facts with sources, a key on the runner and a permission screen. Nothing else changes.
- Tests run the real provider code against a stand-in with the same wire format, so they are free and can force refusals and failures. `pnpm -F @prism/api live`, part of Verify settings, asks the real API one tiny question per model.
