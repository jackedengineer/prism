# ADR 0010: Several models on one question

Status: accepted, 24 December 2026. Covers the web; the phone reads comparisons and gets its own screen next.

## Context

The teardown found no way to ask more than one model the same thing without opening a second thread, and it is the feature the owner chose to build next. The architecture already said a question may have several answers (a message tree, one run per answer) and the brief drew the screen (A4): columns where there is room, one answer at a time where there isn't, never by swiping.

Until now a second answer to a question always took the place of the first ("Try again", "Try another model"). Comparing needs both kept, and a rule for where the thread goes on from.

## Decisions

1. **One new field on the wire: `run.start.beside`.** With it, the new answer is shown next to the answers already there; without it, it takes their place, as before. Nothing else is stored: no comparison object, no "selected answer". An older app that doesn't know the field ignores it and shows the newest answer, which is what it did before.
2. **The thread's line is read from the tree, not stored.** The answer the thread went on from is the one the next message replies to. Before any reply, the lead is the first answer that is being written or has something to show, in the order the models were asked. So there is no Keep button: replying is keeping. The others stay with their question, a press away ("Opus also answered").
3. **Which place an answer takes is decided in one shared function** (`threadView` in `packages/client`), for web and phone alike. Runs for a question in id order: one with `beside` takes its own model's place, or a new place; one without takes the place of everything. A later try that wrote nothing leaves the earlier saved answer showing, with the failed try's state.
4. **Each answer is admitted on its own.** The architecture said a comparison is admitted all or none. We let each answer through the usual checks (permission, daily allowance, length, model offered) by itself: one model being unavailable or the allowance running out mid-way leaves the answers that did start, each column saying what happened to its own. All-or-none would need a multi-run operation and a second refusal path for little gain at this scale.
5. **At most four models beside each other** (`MAX_COMPARED`), enforced on the server per question, counting the answers on show. More than four columns can't be read, and it bounds what one message can cost.
6. **The set of models to ask is a synced setting**, `compareModels` (ids, comma-separated; empty for one model at a time). The server accepts two to four distinct models it knows. The message box's chip always says what a message will be sent to: "Opus", "Opus + Sonnet", "3 models".
7. **Ticks are applied in order.** Each press in the model list works on the choice as the press before left it (`toggleCompare` in the answering provider), so two quick presses can't lose one. Fewer than two ticked is one model again: the one left.
8. **Layout is by room, not by device.** Columns need 360 px each (`size.compareColumnMin`); otherwise a row of names and one answer at full width. Tabs follow the WAI-ARIA tabs pattern (arrow keys, Home, End); columns are regions named by their model, with a button to bring one to the front.
9. **A message bound for several models is placed where its columns will be from the first frame**, because its words fly there from the tray (ADR 0005) and must not land somewhere the bubble then leaves.
10. **The page can't be scrolled out from under the tray.** `.stage` is `overflow: clip`, not `hidden`. Found while building this: the tray keeps its panels and the threads sheet below the fold, and focusing a tick in the taller model list scrolled the whole page up by 431 px and left it there. A test holds this.
11. **Words.** "Try another model" is now "Ask another model", and its list says per model whether the answer goes "beside this one" or "in place of its answer". Stopping stops every answer still being written. A stopped answer carries no warning mark: it was the person's doing.

## Not in this step

- The phone's own comparison screen and switch (it shows comparisons made on the web through the shared read: the lead answer, and Stop stops them all). Its composer still sends to one model.
- Differences and Combine (brief A4). They need a test on 10 to 20 real comparisons first.
- A per-comparison cost preview. The list says each answer counts toward today's allowance; the usage bar shows the result.

## Consequences

- One message can now start up to four answers, so it can use up to four times the allowance. The daily limit holds as before, because the most each answer could cost is reserved when it starts.
- `run.dispatched` logs `beside`, so the share of answers that come from comparing can be counted.
- A comparison's answers each see the same context: the thread up to the question. A reply sees only the answer it replied to, not the others.
- Reading the line from the tree means an old thread never needs migrating, and two devices can't disagree about which answer was kept.
