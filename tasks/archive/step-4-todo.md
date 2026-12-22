# Step 4 todo

## Task 1: Models and prices
- [x] Three Claude models with dated prices; distinct `bestFor` lines, checked by a test
- [x] Cost in whole micro-dollars, including cache reads and writes and Haiku's higher price over 100K

## Task 2: Anthropic provider
- [x] Streams text; reports usage so far; end, cut-off, refusal, fallback and every error kind mapped
- [x] No provider text in errors or logs
- [x] Runner picks the provider by model; stop during thinking is charged; blocked answers keep no text

## Task 3: Server rules
- [x] `welcome.models`; only listed models accepted (simulated ones outside production)
- [x] No answer without current consent; history kept
- [x] Daily limit held and settled; parallel answers can't pass it by more than one answer
- [x] Threads over the length limit are refused with a way forward

## Task 4: Client core
- [x] Answer options from local data; consent and default model actions

### Checkpoint A: server and shared code tested end to end with a stand-in Anthropic

## Task 5: Web
- [x] Picker in the message box, by keyboard too; permission screen before the first message; withdraw

## Task 6: Phone
- [x] The same on the phone

## Task 7: Ship
- [x] Deploy passes the key to the runner; Verify settings checks it; runbook; ADR 0003
- [x] Browser tests for permission, picker and a real-shaped answer
- [ ] A live answer on staging (carried over to step 5: checked by the owner)

### Checkpoint B: the owner gets a real answer on web, iPhone and Android

## Found while building
- [x] A reply sent the moment an answer finished left that answer out of what the model read: reads on a device now see one moment in time (ADR 0003, decision 10)

## Carried over
- [ ] Step 3: checked on a real Android phone and in Expo Go (owner)
- [ ] Report entry point, with the report screen (a later design batch)
- [ ] Before launch: phone sign-in returns through verified App Links and Universal Links (https), not the prism:// scheme another app could claim (security review)
- [ ] Before launch: our own safety check on questions and answers (architecture §12)
- [ ] Smoke test a signed-in socket on staging (needs a test account)
- [ ] Sign-out with changes not yet sent: say how many and ask first
- [ ] After a restore, send devices' changes newer than the restore point back to the server (review finding 7)
