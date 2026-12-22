# Step 4: real answers from Anthropic

Source: `docs/02-architecture.md` (§9, §10, §17), `docs/03-design-brief.md` (A5, A7), `docs/04-store-rules.md` (Phase 1 consent row), `prism-design/flows.js`.

## Goal

The owner asks a question on the web or in Expo Go and a Claude model answers, straight from Anthropic, on staging.

Done when: nothing goes to Anthropic before a clear yes; the person can pick a model; a day's spending per person is capped by the server; stops, cut-offs, refusals and outages each say what happened; and staging without an Anthropic key still works with simulated answers.

## Decisions

- **The official SDK, in the runner only.** `ANTHROPIC_API_KEY` is a secret of the runner Worker. The API Worker gets only the fact that Anthropic is set up (`AI_COMPANIES`).
- **Models are data** in `packages/models`: name, what each is best for, prices (dated, from Anthropic's page), output limit. Default: Claude Opus 5.6.
- **The server says which models it can answer with**, in the sync `welcome`. The app keeps the list with its data, so it is there offline. Older apps ignore the field.
- **Consent is a synced setting, `consent.<company>`**, holding the version of the wording agreed to; empty means withdrawn. The workspace object also keeps a `consents` history and checks it in the same transaction that starts an answer. (The architecture put this table in Postgres; the check then needs a network call and can race a withdrawal. See ADR 0003.)
- **A refused answer is a failed answer.** No permission, over the daily limit, or too long: the question is saved, the answer says why, and Try again works. Nothing is sent.
- **Spending: hold, then settle.** Starting an answer holds its maximum cost against the day (UTC); finishing replaces the hold with the real cost. An answer whose thread is deleted keeps its hold. Overspend is at most one answer.
- **Usage is a running tally.** The provider reports usage so far with every event, so a stop during silent thinking is still charged.
- **Continue is an instruction**, because current Claude models refuse a prefilled answer.
- **Refusals:** Anthropic's own fallback model may answer instead on Opus and Sonnet; the receipt names the model that really answered. If all decline, the answer is `blocked` and its partial text is dropped.

Not in this step: Auto, Fast, Balanced and Deep modes, favourites, filters, compare, other companies, our own safety check, shortening long threads, a settings screen.

## Tasks

1. Models, prices and cost arithmetic.
2. Anthropic provider and the runner.
3. Server rules: which models, consent, daily limit, length limit.
4. Client core: answer options, consent, model choice.
5. Web: picker and permission screen.
6. Phone: picker and permission screen.
7. Deploy, settings check, runbook, ADR; browser tests against a stand-in Anthropic server.

### Checkpoint: the owner gets a real answer on web, iPhone and Android.

## Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Strangers with a Google account spend the owner's money | High | Per-person daily limit here; a low monthly limit on the Anthropic workspace |
| The provider's error text quotes the prompt into logs | High | Only a kind, status and short code leave the provider; tested with a secret in the error body |
| Long silent thinking looks like a stall | Medium | Every event resets the stall timer; the screen says Thinking |
| Permission wording that isn't true | High | Each line sourced and dated in the ADR; versioned, so a change asks again |
