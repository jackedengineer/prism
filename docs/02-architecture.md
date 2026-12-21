# Architecture: Prism

Prism is a placeholder name and has not been checked for trademarks. Written 17 December 2026. Status: proposal, nothing is built yet.

Companion documents: `01-t3-chat-teardown.md` (evidence), `03-design-brief.md` (for the design agent) and `04-store-rules.md` (Google Play and App Store requirements).

## 1. Summary

Prism is an AI workspace for people who already use several models. **Ask once, get the best answer, and keep the work.**

It is **mobile first**: a native app for iPhone and Android, and a web app. Sign in with the same account and both show the same threads, drafts and running answers.

The architecture rests on nine decisions:

1. **The phone sets the standard.** Speed and behaviour are designed, budgeted and tested on phones before the web.
2. **One shared core, two real interfaces.** Sync, data and rules are shared code. Screens are built separately for phone and web, so neither feels like a copy of the other.
3. **The device holds a full copy of your work.** Reading, searching and writing happen against a local database, then sync.
4. **Each workspace has one small server-side home** that puts its changes in order. No shared multi-tenant chat table.
5. **Answers are generated on the server, independent of any device.** Locking the phone or closing the laptop never kills an answer.
6. **A conversation is a tree.** Edits, retries, branches and model comparisons are all the same thing: siblings.
7. **Every answer carries a record** of what the model saw, why it was chosen and what it cost.
8. **Models are data, not code.** Adding one is a registry entry.
9. **Store rules are requirements.** Google Play and App Store policies are built in from the first phase, not checked at the end.

## 2. What "100x better" means here

No honest single number covers a whole product. T3 Chat is already fast and polished, and on several things we should only aim to match it. The large gains are available on specific jobs where its structure holds it back.

| Job | T3 Chat today (measured) | Our target | Type of gain |
|---|---|---|---|
| See your own message after Enter | 547 ms existing thread, ~1,200 ms new thread | Under 50 ms, 95% of the time | 10–25x |
| Find something said months ago | Titles only | Every message, results under 50 ms, opens at the exact passage | Not possible → instant |
| Compare three models on one question | Three retries through a two-level menu | One keystroke, all at once, side by side | Many steps → one |
| Use it offline | Nothing stored on the device | Read, search, draft and queue | Not possible → possible |
| Ask on the phone, lock it, read the answer later | Not tested. Their feedback board mentions an Android app; I found no iPhone app or store listing | The answer finishes on the server, and a notification opens it at the start | To be measured |
| Know what an answer cost | A bar with no number | Estimate before, exact receipt after | Not possible → possible |
| Know what the model was shown | Not visible | Full list, one click | Not possible → possible |
| Switch between loaded threads | 69–90 ms | Under 50 ms | Parity |
| Answer rendering quality | Very good | Same or better | Parity |

T3 Chat timings are small samples from one machine. Re-measure them with the same script before using them publicly.

## 3. Scope

### Version 1

- Native apps for iPhone and Android, and a web app, with everything in sync.
- Chat with automatic or manual model choice. Auto uses fixed rules.
- Compare up to four models, see where they differ, then keep one or combine them.
- Branching inside a thread, with named branches.
- Full search on the device, offline reading, drafting and queueing.
- Projects with instructions and files. Files must fit in the model's context.
- Outputs: documents, code, tables and diagrams saved with versions.
- The "What the model saw" panel and per-answer receipts.
- Web search with citations.
- Memory that the user adds, edits and deletes.
- Phone essentials: notifications when an answer is ready, sharing into Prism from other apps, camera and file attachments, and dictation.
- Import from ChatGPT and T3 Chat; export and deletion of everything.
- Sharing a read-only snapshot, and bring your own key.

### Not in version 1

Image studio, voice conversations, team administration, agent marketplace, home screen widgets, Live Activities, scheduled tasks, connected tools (MCP), code execution, suggested memories, and search inside files too large for the model. Each is sensible later. None is the reason someone switches.

If version 1 must shrink further, cut sharing, own keys and Combine, in that order.

### Assumptions

- A very small team, so few moving parts and one main hosting platform.
- The first users are individuals: developers, researchers, founders, writers.
- iPhone and Android launch together from one codebase. The web app launches with them.
- People move between phone and computer during the same piece of work.

## 4. Quality targets

Every number below must hold on the **slowest supported phones**, not the newest ones. Our two reference devices are an iPhone 13 and a budget Samsung Galaxy A-series phone with 4 GB of memory. Feel is judged on release builds on those two phones, never in a simulator.

### On the phone

| Attribute | Target | How we check |
|---|---|---|
| Cold start to a text box you can type in | < 1.0 s iPhone, < 1.5 s Android, p90 | Release build on both reference phones, every night |
| Return to the app | < 300 ms, with the last screen intact | Same |
| Your message appears after Send | < 50 ms p95 | Same |
| Open a thread | < 100 ms p95 at 5,000 threads | Same |
| Search | < 100 ms p95 at 100,000 messages | Same |
| Smoothness while text streams | Under 1% of frames late while scrolling | Frame trace, including a 300-message thread |
| Keyboard | The text box moves in step with the keyboard, with no jump | Slow-motion recording |
| Back from background to fully caught up | < 1 s p95 on 4G | Network simulator |
| Notification tap to readable answer | Title and question < 300 ms; answer < 1 s p95 on 4G | Automated test |
| Memory with a 300-message thread open | < 300 MB | Nightly trace |
| Download size | < 60 MB | Build fails above budget |
| Crashes and freezes seen by users | < 0.3% and < 0.2% of daily users | Google treats 1.09% and 0.47% as bad behaviour ([Android vitals](https://developer.android.com/topic/performance/vitals)) |

### On the web

| Attribute | Target | How we check |
|---|---|---|
| Message echo | < 50 ms p95 | Automated browser test in CI |
| Open a thread on the device | < 50 ms p95 at 5,000 threads | Synthetic large workspace in CI |
| Search | < 50 ms p95 at 100,000 messages | Same |
| App start, returning visit | < 500 ms to a usable text box | Lab test on a mid-range laptop |
| First-load JavaScript | < 250 KB compressed | Build fails above budget |

### Everywhere

| Attribute | Target | How we check |
|---|---|---|
| A change on one device appears on another | < 500 ms p95 when both are online and open | Phone and browser test pair |
| Our added delay before the first token | < 150 ms p95 | Tracing on the server, model time excluded |
| Answer survival | No received text lost when a device disconnects; at most 250 ms lost if a server restarts | Fault-injection test |
| Sync | All devices converge after any offline sequence | Property-based tests |
| Accessibility | WCAG 2.2 AA; VoiceOver and TalkBack; text at 200% | Automated checks plus a manual pass |

## 5. System overview

```mermaid
flowchart TB
  subgraph DEV["Your devices, each with a full copy in SQLite"]
    APP[Phone app<br/>iPhone and Android]
    UI[Web app]
  end
  subgraph CF["Cloudflare"]
    WS[Workspace object<br/>one per workspace<br/>source of truth]
    RUN[Run object<br/>one per answer]
    API[API Worker<br/>sign-in, uploads,<br/>share sheet]
    ACC[Account object<br/>balance, purchases]
    NOTE[Notifier]
    GW[Model gateway<br/>and tool runner]
    R2[(R2 files)]
  end
  PUSH[Apple and<br/>Google push]
  PG[(Postgres)]
  P[Model providers]
  STORE[App Store,<br/>Google Play, Stripe]

  DEV <-->|sync| WS
  DEV <-->|live answer| RUN
  DEV --> API
  WS -->|start, save| RUN
  WS -->|reserve| ACC
  RUN -->|settle| ACC
  WS --> NOTE --> PUSH
  RUN --> GW --> P
  API --> R2
  ACC --> PG
  ACC ---|purchases| STORE
```

"Object" here means a Cloudflare Durable Object: a small single-threaded server with its own SQLite database. The API Worker checks every connection before it reaches one.

## 6. Key decisions

### D1. Device-first storage with SQLite

**Decision.** Both apps read and write a SQLite database on the device. The phone uses a native database file. The browser uses SQLite in a worker, stored in the origin private file system. The tables, queries and sync code are the same.

**Why.** It is the only way to get instant search over all messages, instant echo and offline use together. SQLite also gives us the same query language and full-text search on phone, web and server.

**On the phone.**

- `expo-sqlite` includes full-text search by default on iPhone and Android. ([Expo](https://docs.expo.dev/versions/latest/sdk/sqlite/)) Use only its asynchronous calls, because the synchronous ones can block the interface.
- The share sheet and any later widgets never open this database. iOS ends an app that holds a lock on a shared file while being suspended ([Apple forum](https://developer.apple.com/forums/thread/728957)), and one database used by two processes is a known source of trouble. They send to the server directly, or leave the item in a small inbox file that the app sends when it next opens.
- The database is encrypted by the phone's own storage protection, and left out of iCloud backups, Google backups and Android's [phone-to-phone transfer](https://developer.android.com/about/versions/12/backup-restore). A copied phone would otherwise replay old unsent changes. If no local database is found at launch, the app registers as a new device.

**In the browser.**

- Use SQLite's `opfs-sahpool` storage. It needs no special cross-origin headers and SQLite's documentation calls it the fastest option. ([SQLite](https://sqlite.org/wasm/doc/trunk/persistence.md))
- It allows one open connection per origin, so a second tab would fail. One tab is elected leader with the Web Locks API and holds the database. Other tabs send it their queries. When the leader closes, another takes over, and tabs resend any write that wasn't confirmed, matched by ID so nothing is applied twice.
- **By default this storage deletes itself if it fails to start**, which would destroy unsent messages. Use SQLite 3.54 or later with `preserveOnInitFailure: true`, start it only while holding the lock, and retry with increasing waits.
- Browsers may clear local data. The server stays the source of truth, and the app asks for persistent storage. Only unsynced changes are at risk, so sync status is always visible.

**Trade-off.** More client complexity than a thin app. Multi-tab handover is the riskiest piece of web code, so it is proved in Phase 0.

**Fallback.** Where this storage isn't available, such as some private windows, run in memory and use server search.

### D2. One Durable Object per workspace

**Decision.** Each workspace's threads, messages, projects and memory live in one Durable Object with its own SQLite database. A personal account starts with one workspace.

**Why.**

- One writer means changes get a clean order without locks.
- Data is separated physically, so a missed filter can't leak another user's chats.
- Idle workspaces cost almost nothing, because sockets can stay open while the object sleeps. ([Cloudflare](https://developers.cloudflare.com/durable-objects/best-practices/websockets/))
- A shared workspace later is the same thing with more members.

**Limits that shape the design** ([limits](https://developers.cloudflare.com/durable-objects/platform/limits/), [location](https://developers.cloudflare.com/durable-objects/reference/data-location/)):

- 10 GB per object, so files live in R2.
- 8 MB per row, so any message over 256 KB is stored in R2 and referenced.
- About 1,000 requests per second per object, so answer streaming must not pass through it.
- An object cannot move after creation, so its region is fixed when the workspace is created.

**Alternatives considered.**

| Option | For | Against |
|---|---|---|
| Convex (T3 Chat's reported choice) | Quickest to build, live updates included | Client cache is not a full offline copy |
| Postgres + Zero | Generally available since March 2026, mature queries | [Does not support offline writes](https://zero.rocicorp.dev/docs/connection#offline); token streaming still needs a separate system |
| Postgres + Electric or PowerSync | Good sync to local databases | Another service to run; shared tables need careful access rules |
| **Durable Object per workspace** | Isolation, ordering, low idle cost, one platform | We own a small sync protocol; tied to Cloudflare |

**The main objection.** T3 Chat's founder reportedly built a custom sync engine, then moved to Convex because parts were hard to maintain. ([summary of his video](https://rosetta.to/u/t3dotgg/i-changed-databases-again-please-learn-from-my-mistakes)) We reduce that risk by keeping the problem small: messages never change once written, one server orders everything, and there is a short, fixed list of changes. If the Phase 0 tests don't pass, we keep the same server design but allow writing only while online, with a read-only copy on the device. That keeps fast reading and search, and gives up queueing changes while offline.

### D3. One Durable Object per answer

**Decision.** A separate Run object calls the model, stores the output as it arrives and serves it to any device.

**Why.** The answer belongs to the server, not the device. This matters most on phones, where the system suspends an app seconds after the user leaves it. You can ask on the phone, lock it, and find the finished answer on either device.

**Details.**

- Clients read with an offset and reconnect from where they stopped. This copies the reading pattern of the open [Durable Streams](https://electric.ax/products/durable-streams) protocol, so we could adopt it fully later.
- Live text is sent every 50 ms. It is saved every 250 ms to limit write cost.
- The run code ships as its own Worker, so frequent app releases don't touch running answers. When that Worker itself is updated, Cloudflare delays the restart by up to 5 minutes by default. We set that to 15, longer than our 10-minute answer limit. The delay is best effort, so recovery still has to work. ([Cloudflare](https://developers.cloudflare.com/durable-objects/deployments/durable-objects-code-updates/))

**Trade-off.** A crash can lose up to 250 ms of text. The answer is then marked interrupted and can be continued.

**Continuing.** Continue sends a new `run.start` with `continueMessageId` naming the cut-off answer. It must be an answer to the same question. The model's context ends with that answer, and the provider carries on from its last word: assistant prefill where the provider supports it, otherwise an instruction to continue. The run's stream starts with the earlier text, so it shows at once, and the saved answer holds the whole text. Only the new words are charged. The earlier answer stays as a previous version.

### D4. Conversations are trees

**Decision.** Every message has a parent. Editing, retrying, branching and comparing all add a sibling.

**Why.** One structure covers four features. Nothing is overwritten, and branches stay inside their thread instead of becoming duplicates in the sidebar.

### D5. Postgres for accounts and money only

**Decision.** Accounts, subscriptions, the billing ledger, share link records and the model registry live in managed Postgres, reached through Cloudflare Hyperdrive.

**Why.** This data needs reporting, joins and payment-provider integration. Chat content never goes there. The snapshot behind a share link is stored in R2.

### D6. Direct connections to the big three, OpenRouter for the rest

**Decision.** Connect directly to Anthropic, OpenAI and Google. Use OpenRouter for other providers. Both sit behind our own interface.

**Why.** Direct connections give the best caching, newest features and clearest data terms. OpenRouter gives breadth and can restrict requests to zero-retention endpoints. ([OpenRouter](https://openrouter.ai/docs/guides/routing/provider-selection))

### D7. One Expo app for both phones, with a separate web app

**Decision.** Build the phone app with Expo and React Native. Build the web app with React and Vite. Share everything below the interface, and nothing above it.

| Shared | Separate |
|---|---|
| Sync protocol, database tables and queries, outbox | Screens, layout, navigation |
| Types, validation, model registry, Auto rules | Gestures, keyboard handling, motion |
| Cost estimates, formatting, interface text | Rendering of messages |
| Design tokens, exported for each platform | Components |

**Alternatives considered.**

| Option | For | Against |
|---|---|---|
| **Expo** | One app for both phones, shares our TypeScript core, native text, sheets and navigation, fast fixes | Chat screens need careful native work |
| Swift and Kotlin | Highest ceiling | Two phone apps plus the web, and the sync engine written three times |
| One React Native codebase for phone and web | Least code | The web app would suffer, and long documents and keyboard use are where it must be strong |
| Installable website or web view | Cheapest | Weak keyboard handling, sharing and background behaviour. It fails the brief |

**Evidence.** Vercel built its v0 iPhone app this way. It shared types and helpers, but not interface or state, and its hardest problems were the keyboard, messages of changing height and scrolling. ([Vercel](https://vercel.com/blog/how-we-built-the-v0-ios-app)) We should expect the same, so those go into Phase 0.

**Fallback.** If the thread screen misses its budgets on the slow Android phone, rebuild that one screen natively inside the same Expo app. Everything else stays.

### D8. Send our own notifications

**Decision.** A small Notifier service sends directly to Apple and Google.

**Why.** Expo's push service is convenient but has [no service guarantee](https://docs.expo.dev/push-notifications/sending-notifications/). Sending directly also lets us encrypt the thread title for the device, so neither Apple nor Google can read it. On iPhone this needs a small notification extension. Its key, like the sign-in tokens, is stored so it works while the phone is locked but never moves to another phone. ([Expo](https://docs.expo.dev/versions/latest/sdk/securestore/))

## 7. Data model

### Workspace database (server and device)

| Table | Key fields |
|---|---|
| `projects` | id, name, instructions, default_mode, archived_at |
| `threads` | id, project_id, title, title_source, head_message_id, pinned_at, last_activity_at, last_read_at, deleted_at |
| `drafts` | thread_id (or `new`), device_id, text, attachments, mode, updated_at |
| `messages` | id, thread_id, parent_id, role, parts (JSON), run_id, compare_group_id, created_at |
| `branches` | id, thread_id, leaf_message_id, name |
| `runs` | id, thread_id, prompt_message_id, answer_message_id, kind (`answer`, `combine`, `differences`), stream_ref, model_id, mode, route_reason, manifest (JSON), usage (JSON), cost_micros, status, error |
| `outputs` | id, project_id, thread_id, kind, title, current_version |
| `output_versions` | id, output_id, version, content or file_id, created_by_run_id |
| `sources` | id, project_id, file_id, title, kind, text_status, token_count |
| `memories` | id, text, scope, origin_message_id, created_at |
| `settings` | key, value (only those that should follow the user, such as default mode) |
| `ops` | seq, op_id, device_id, type, payload, created_at |

Rules:

- IDs are created on the device (UUIDv7), so retries are harmless.
- `messages` rows never change after they are written. The only exception is deletion, which clears the content. An answer's ID is set when its run starts, and its row is written when it ends.
- Only a user action moves `head_message_id`, the open end of a thread. A finishing run never does, so a slow answer can't take over the thread.
- `title_source` is `auto` or `user`. The app never renames a thread marked `user`, and names an `auto` thread once.
- Money is stored in whole micro-dollars, never decimals.

### Message parts

A message is a list of typed parts: `text`, `reasoning`, `code`, `image`, `file`, `tool_call`, `tool_result`, `citation`, `output_ref`. Unknown types show a plain fallback, so older clients survive new features.

### Postgres

`users`, `auth_identities`, `devices` (platform, app version, push token, public key), `consents` (what was agreed to and when), `workspaces`, `memberships`, `subscriptions` (with the store that sold it), `purchases`, `ledger_entries`, `provider_keys` (encrypted), `share_links`, `content_reports`, `models`, `audit_events`.

## 8. Sync

1. The app writes a change to the local database and to an outbox in one transaction. The screen updates immediately.
2. The outbox is sent over the socket. Each change has an ID.
3. The Workspace object checks permission, applies the change, gives it the next sequence number and broadcasts it.
4. Each device stores the last number it has seen. On reconnect it asks for everything after that.

Starting an answer is also a change. It travels in the same ordered queue as the message, thread and project edits it depends on, so a model can never be asked before its context has arrived. Run status syncs too, which is how a second device finds an answer in progress.

| Situation | Rule |
|---|---|
| Two devices add messages to one thread | Both are kept. A message becomes the open branch only if its parent is still the end of the thread when it reaches the server. Otherwise it is kept as a branch, and its answer waits for a yes |
| Two devices rename the same thread | The last one to reach the server wins |
| Two devices edit the same output | Both are saved as versions. The last one to arrive is current |
| One deletes while another adds | Deletion wins; the added text goes to a "Recovered" list for 30 days |
| Device offline longer than the 30-day change log | Download a fresh copy, then replay the outbox |
| Answer requested while offline | It starts on reconnect. If it has waited over 10 minutes or costs over the user's limit, ask first |
| Change rejected by the server | Roll back on screen, explain, offer to copy the text |
| New device | Titles and the last 90 days first, then older history in the background. Server search covers the gap |

Changes are a fixed list: create, update or delete for projects, threads, branches, drafts, settings, sources, memories and outputs, append for messages, and start, stop and status for runs.

### Phone and web together

The same account on two devices should feel like one app with two windows.

| What | How it behaves |
|---|---|
| Threads, projects, outputs, memory | Appear on the other device within half a second when both are open |
| A running answer | Streams on both. Stop works from either |
| Read and unread | Reading on one clears the dot on the other, and removes the notification when that app next runs |
| Drafts | Saved about a second after typing stops, then synced. **Never replace text in a box that is focused or has unsent edits.** Each device keeps its own draft and offers the other one. Using a draft moves it, and sending clears every copy |
| Main path of a thread | Choosing an answer on one device applies to both. If the other device is reading that thread, it stays where it is and shows a small notice |
| Where you left off | Opening the phone within an hour offers the thread last used on the computer, as one quiet row. It never jumps there by itself |
| Theme, text size, notification settings | Stay on each device |
| Signing out | Removes the local database from that device only. Warns first if something hasn't been sent |

### Life on a phone

Phones suspend apps within seconds and change networks constantly. The design assumes it.

1. **Open.** Draw from the local database first, with no network wait. Then connect and catch up.
2. **Send, then lock the phone.** The system gives an app only a few more seconds. A small native sender hands the waiting changes to the phone's own background transfer service, over ordinary HTTP with the same IDs, so a change sent twice is applied once. If it still hasn't gone, a local notification says "Not sent yet. Open Prism to send it." It is cancelled once the server confirms.
3. **Leave.** Close the socket. Apart from delivering waiting changes, nothing runs in the background, and no polling drains the battery.
4. **Answer ready.** Send one notification, to the device that asked, unless a device has that thread on screen, in front, and was used in the last 60 seconds. A forgotten laptop tab must not silence the phone. A comparison sends one, when all its answers are done. An answer that stopped early sends one too.
5. **Return.** Fetch changes after the last number seen, and resume any running answer from its offset.

Background refresh is a bonus, never something we rely on. Apple limits silent pushes to [two or three an hour and doesn't guarantee them](https://developer.apple.com/documentation/usernotifications/pushing-background-updates-to-your-app), and iOS runs scheduled background work [mostly overnight](https://docs.expo.dev/versions/latest/sdk/background-task/).

### Old app versions

People update phone apps slowly, so a server change must not break an app released months ago.

- The server supports every released protocol version for at least 12 months.
- Each version's recorded traffic is replayed against the server in CI.
- New message parts show a plain fallback in older apps.
- If a version must be retired, the app shows a clear update screen and still allows reading and export.

### Backup and restore

- Durable Objects can be rolled back to any point in the last 30 days. A daily export to R2 covers the loss of an object. Exports are kept for 30 days.
- Each workspace has an **epoch** number, raised on every restore and sent on every connection. If a device's epoch differs, it first sends back any rows newer than the restore point, then downloads a fresh copy and replays its outbox. Without this, devices would silently skip changes, or lose work they still had. The Account object refuses any run ID it has already dispatched, so a replay can't start an answer twice.
- A list of deleted IDs is kept outside the workspace and applied again after a restore, so deleted content stays deleted.

### Temporary threads

They are kept in one file on that device only, and never enter the workspace, search, backups or memory. They are deleted on leaving, or one hour after last use, because a phone can close a waiting app at any moment. Their drafts never sync, and their notifications say only "Your answer is ready". To start an answer, the app sends the whole conversation with the request, and the Workspace passes it to the Run without storing it. The server keeps the answer for up to one hour so it can be resumed, then deletes it. The cost entry stays, without any content.

## 9. Life of an answer

```mermaid
sequenceDiagram
  participant U as App
  participant L as Local DB
  participant S as Workspace
  participant M as Account
  participant R as Run
  participant P as Provider
  U->>L: Save message and run request, show message
  L->>S: Send both, in order
  S->>S: Apply in one step, choose model
  S->>M: Reserve the maximum cost
  M-->>S: OK
  S->>R: Create and start
  S-->>U: Run status and stream address
  R->>S: Read conversation and sources
  R->>R: Build prompt, save manifest
  R->>P: Request
  P-->>R: Text
  R-->>U: Stream from offset
  R->>S: Save final answer
  R->>M: Settle real cost
```

The Workspace sets a timer before each outside call. If it restarts halfway, it picks up from the saved status instead of starting twice.

### When things go wrong

| Failure | What happens | What the user sees |
|---|---|---|
| Connection drops | The run continues; the app resumes from its offset | Text catches up, no error |
| Provider returns an error before any text | One retry through another host, then the next model if the user allows it. Reserve again if that model costs more | "Opus was unavailable. Sonnet answered instead." |
| Provider stops midway | Partial text is saved | "This answer stopped early" with **Continue** |
| Run object restarts before calling the provider | Start again | Nothing |
| Run object restarts after calling the provider | Never call again automatically, because the first call may be billed. Mark as interrupted | "This answer stopped early" with **Continue** |
| Question not allowed by the safety check | The run never starts and nothing is charged | The question is kept and can be edited, with the reason |
| Answer stopped by the safety check | The run ends as `blocked`. Only what was used is charged | Text hidden, reason shown |
| Money runs out between tool steps | The run ends and partial text is saved | "This answer stopped because your balance ran out. Add credit to continue." |
| Workspace unavailable at save time | Keep the answer, retry on a timer | Answer still visible |
| Same request sent twice | The second is ignored, same run ID | One answer |
| Balance too low | Run never starts | Message is kept, with cheaper options offered |
| Phone is locked mid-answer | The run continues; a notification is sent when it's done | The title and question at once, then the finished answer |
| Phone changes from Wi-Fi to mobile data | Reconnect and resume from the offset | Nothing |
| App is offline | Message waits in the outbox | "Will send when you're back online" |

The Account object keeps a permanent record for each run: `reserved`, `dispatched`, then `settled`. If a run disappears after `dispatched`, it is settled at its estimated usage, not refunded in full, because the provider may still bill us.

## 10. Models

### Registry

Each model is a record:

```json
{
  "id": "anthropic/claude-sonnet-5-5",
  "label": "Claude Sonnet 5.5",
  "host": "anthropic-direct",
  "strengths": ["coding", "long documents", "careful writing"],
  "best_for": "Everyday work that needs accuracy",
  "inputs": ["text", "image", "pdf"],
  "features": { "tools": true, "effort": ["low", "medium", "high"] },
  "context_tokens": null,
  "price": { "input": null, "cached_read": null, "output": null },
  "data_policy": { "trains": false, "zero_retention": null },
  "status": "active",
  "replaced_by": null
}
```

Empty values must be filled from the provider's own documentation and dated. A daily job compares prices and flags changes for review. Every `best_for` line must be distinct, and a check fails if two active models share one.

### Modes instead of model names

Most people should choose a mode, not a model:

| Mode | Meaning |
|---|---|
| **Auto** (default) | Prism picks and says why |
| **Fast** | Quick and cheap |
| **Balanced** | Everyday quality |
| **Deep** | Slower, more thorough |
| **A specific model** | Full control, one click deeper |

### How Auto chooses

1. **Requirements.** Remove models that can't handle the input: images, length, tools, privacy setting.
2. **Difficulty.** Fixed rules based on length, code, file types and words such as "prove" or "compare". If unclear, use Balanced. A small classifier model comes later, only if it beats the rules.
3. **Stay put.** Prefer the model already used in the thread. Switching loses the provider's cache, and reading cached text costs a tenth of the normal input price or less on Claude models. ([Anthropic](https://platform.claude.com/docs/en/build-with-claude/prompt-caching))
4. **Budget.** Respect the user's limit for a single answer.
5. **Explain.** Save one short reason, such as "Long contract, needs careful reading".

The same rules run on the device for the estimate and on the server for the decision. Later, learn from what people do: overrides, retries and which answer they keep when comparing. Don't claim Auto is "best" until it beats always-Balanced in our own tests.

### Comparing

- One message, up to four runs, each a sibling in the same group. Comparing an existing answer reuses it as the first member.
- The group is reserved in one step. Either every model starts or none does, and the user is told why.
- **Differences** is a small run on a fast model. It runs once, when every answer has finished, failed or been stopped. After two, the user can ask for it early, and a later answer can then be added for under $0.01. It returns topics, positions and exact quotes. Quotes that don't appear in the answers are thrown away.
- **Keep** makes one answer the main line and stops any that are still running. The rest remain as branches. Sending a follow-up counts as keeping the selected answer.
- **Combine** runs on the finished answers only, and needs at least two. It notes where they disagree and links each point to its source answer.

### Safety check

Every question is checked before it is sent, and every answer as it streams, for all providers and for users' own keys. The question check runs alongside preparing the prompt, so it fits inside our 150 ms target. Use a small model from a company already on the consent list, or run it ourselves, so no extra company receives messages. Its cost is ours and isn't yet in section 13. Repeated serious abuse blocks an account: reading and export still work.

### Building the prompt

Fixed order, so the unchanged start can be cached: tools, system and project instructions, pinned sources, memory, conversation, new message.

When it doesn't fit, older turns are summarised and the original is kept. Content is never dropped silently. The result is saved as a **manifest**:

```json
{
  "total_tokens": 18420,
  "cached_tokens": 15200,
  "items": [
    { "kind": "instructions", "label": "Project: Pricing research", "tokens": 320 },
    { "kind": "source", "label": "interviews.pdf", "tokens": 9100, "pages": "1-22" },
    { "kind": "memory", "label": "Prefers short answers", "tokens": 12 },
    { "kind": "summary", "label": "12 earlier messages, summarised", "tokens": 640 },
    { "kind": "message", "label": "8 recent messages", "tokens": 8348 }
  ]
}
```

This powers the "What the model saw" panel. It is also our best debugging tool.

## 11. Search, files, memory and outputs

**Search.** SQLite full-text index over messages, titles, outputs and file text, on the device. Filters: project, model, date, has code, has file. Meaning-based search comes later, once we have real queries that keyword search fails.

**Files.** Upload directly to R2, check type and size, extract text in an isolated worker, count tokens. In version 1 a file goes in whole, or the user picks pages. Searching inside larger files comes later. The panel always says which pages were used. Citations store the page and the exact text, so the app can show that page's extracted text with the passage highlighted.

**On the phone.** Photos come from the system photo picker, so Prism never asks for access to the whole library. Documents come from the system file picker, and the camera asks only when first used. Dictation uses on-device speech recognition where the phone has it, and audio is never stored or sent to us. Where it doesn't, the keyboard's own microphone still works. Anything shared from another app becomes a new thread through a small sheet that doesn't open Prism. That needs our own native share extension on both phones, because Expo's version is experimental and opens the app. ([Expo](https://docs.expo.dev/versions/latest/sdk/sharing/))

**Memory.** In version 1 the user selects text and chooses Remember. Suggestions come later and will always need approval. Each memory links back to the message it came from. Memories can be global or limited to one project. Temporary chats never read or write memory.

**Outputs.** A document, code file, table or diagram worth keeping becomes an output with versions. Asking for a change to a selected passage rewrites only that passage. HTML previews run in a locked-down frame on a separate domain with no network access.

## 12. Tools

- Built in: web search, page fetch, calculator. Code execution comes later in [Cloudflare Sandbox](https://developers.cloudflare.com/sandbox/), with outbound network off by default.
- Connected tools come after version 1. They will use the Model Context Protocol, over HTTP with OAuth 2.1. The current spec is stateless, which suits this design. ([MCP](https://modelcontextprotocol.io/specification))
- Reading is allowed once a tool is connected. Anything that writes, sends or deletes asks every time and shows exactly what will happen.
- Each run has limits: 25 tool calls, 10 minutes and the user's cost limit.

## 13. Money

1. Before sending, the app shows a likely cost from local token counts and registry prices, with the maximum one click away.
2. The server picks the model, then reserves the **maximum** for that step: input plus the output limit. If the balance covers the likely cost but not the maximum, it lowers the output limit to fit, and refuses only below the likely cost. It reserves again before each round of tool use. Parallel runs therefore can't overspend.
3. After the answer, the real cost is settled and the rest released.
4. Entries go to the Postgres ledger, which is append-only. Each has a unique key made from the run and step, because queues can deliver twice. A nightly job compares it with provider invoices.

**The rule that matters:** show money as money. "$0.04, $6.20 left this month" replaces a bar with no number.

With the user's own key, requests cost them directly, and Prism shows the estimate without reserving.

### Buying on phone and web

- One subscription record per account, whichever store sold it: App Store, Google Play or Stripe. Store servers notify the Account object, and every device updates.
- Anything sold on the web must also be sold inside the phone apps. Apple requires this for purchases used across platforms. ([Guideline 3.1.3(b)](https://developer.apple.com/app-store/review/guidelines/))
- **Two balances:** the monthly allowance resets, and added credit **never expires**, because Apple doesn't allow purchased credits to expire. Use the allowance first.
- A person who already pays through one store can't accidentally subscribe through another. Show where the plan is managed.
- Deleting an account doesn't cancel a store subscription. Say so and link to the right place first.
- **Prices shown to users are our prices, not the provider's cost.** Store fees, hosting and support come out of that margin, so check it against the store's fee before fixing the price. Google's US alternative-billing fee is [10% on subscriptions](https://support.google.com/googleplay/android-developer/answer/16497028); standard fees elsewhere need checking.

### What it costs us to run

Platform cost per **1 million answers** a month, using [published prices](https://developers.cloudflare.com/durable-objects/platform/pricing/). Assumes 12 seconds per answer and 250 ms saves. The row count is a guess until Phase 0 measures it: 96 for saving and clearing the stream, and the rest for messages, change log, billing and search indexes.

| Item | Working | Cost |
|---|---|---|
| Rows written | 250 per answer: 250M − 50M included, at $1 per million | $200 |
| Run time | 12 s × 0.128 GB × 1M = 1.54M GB-s − 0.4M included, billed as 2M | $25 |
| Requests | about 6M − 1M included, at $0.15 per million | $0.75 |
| Plan minimum | Workers Paid | $5 |
| **Total** | | **about $231, or $0.0002 per answer** |

Stored data adds $0.20 per GB a month. At 10 KB per answer that is 10 GB, so about $2 more each month. Excluded: Workers requests, queues, Postgres, R2 and search provider fees.

For comparison, a short answer from one of the cheapest current models, Claude Haiku 5.5 at [$0.10 in and $0.50 out per million tokens](https://platform.claude.com/docs/en/build-with-claude/prompt-caching), costs about $0.0006 for 3,000 tokens in and 600 out. So platform cost matters for the cheapest answers, at a little over a third of the model cost. For a $0.02 answer it is about 1%. **Overall, model usage dominates.** Caching, staying on one model and good Auto choices are the main levers, followed by writing fewer rows.

## 14. Security and privacy

### What we protect

Conversations, files, provider keys, connected accounts and balances.

### Main threats

| Threat | Defence |
|---|---|
| Hidden instructions in a web page or file | Permissions are enforced in code. Fetched text is marked untrusted. Write actions always ask |
| Leaking data through images or links in an answer | Remote images are blocked until clicked, then loaded through our proxy. Links show their real destination |
| A link that sends a prompt for you | Links only fill the box. The user presses send |
| Malicious HTML or code in an answer | No raw HTML in messages. Previews run on a separate domain without network or cookies |
| Server tricked into calling internal addresses | Fetch goes through one service that blocks private addresses and re-checks every redirect |
| Stolen provider keys | Encrypted with a separate key per user, used only on the server, never shown again |
| Access to another workspace | Membership checked when the socket opens and on every request |
| Runaway spending | Per-answer, daily and monthly limits; caps on tool calls |
| Share link guessed or forgotten | Long random IDs, a fixed snapshot, a clear list, one-click removal |
| Lost or stolen phone | Sign-in tokens live in the Keychain or Keystore. Optional Face ID or fingerprint lock. Any device can be signed out remotely |
| Private text on the lock screen | Title encrypted for the device, shown only if the phone's preview setting allows it. The message itself is never included |
| Malicious package | Locked versions, install scripts off by default, review of new packages |

### Privacy commitments

- **Ask before the first message is sent.** One screen names the AI companies that receive messages and what is sent, and needs a clear yes. Permission is recorded **per company** and can be withdrawn at any time. The server, Auto and fallbacks skip any company without it. Adding a model from a new company means asking again.
- No training on user content, and only providers with matching terms are enabled by default.
- **Private mode** uses only zero-retention endpoints and shows which models qualify.
- Logs never contain message text. Debug bundles are opt-in and previewed.
- Deleting removes content within 24 hours from messages, the change log, Recovered items, run storage, files, share snapshots and any memory taken from it. It also stops answers in progress. SQLite's `secure-delete` setting is on, so the search index keeps no traces.
- Backups keep deleted content for up to 31 days after that. The screen says so.
- Reporting an answer sends only that question and answer, with the person's agreement.
- Full export at any time, in Markdown and JSON.

This is not end-to-end encrypted, because the server must read messages to call models. Say that plainly.

## 15. Clients

### Phone app

- **Base:** Expo SDK 58 with React Native 0.88, the current documented release. It supports iOS 16.4 and Android 7 upwards. ([Expo](https://docs.expo.dev/versions/latest/)) We support iOS 17 and Android 10 upwards, to keep testing honest.
- **Navigation:** Expo Router with the platform's own stack, sheets and menus. The back gesture on iPhone and predictive back on Android work everywhere.
- **Messages:** Markdown drawn as native text, not a web view. First choice is `react-native-enriched-markdown`, which lists tables, code colouring, maths, selection, screen reader support and right-to-left text. ([project](https://github.com/software-mansion/enriched-markdown)) Its own pages disagree about what is finished, so Phase 0 tests it.
- **List and keyboard:** a virtualised list, LegendList or FlashList, with `react-native-keyboard-controller`, which has a [chat component](https://kirillzyusko.github.io/react-native-keyboard-controller/docs/guides/building-chat-app) for this case. Don't use an inverted list.
- **Motion:** Reanimated and Gesture Handler, on the interface thread only.
- **Diagrams and HTML previews:** the only web views, opened full screen when tapped.

**How the thread screen behaves**

1. Tapping Send moves your message near the top of the screen, and the answer grows below it.
2. The page never scrolls by itself while text streams. A small button jumps to the latest text.
3. Text is added at most once per frame, and finished paragraphs are never redrawn.
4. With several models answering, only the visible answer is drawn live. The others update a status line.
5. The keyboard follows the finger when dragged down. Opening it never loses your place.
6. Each thread reopens at the line you were reading.

**Updates.** Over-the-air updates are for fixes only. New features go through store review, because Apple doesn't allow downloaded code that changes what an app does. ([Guideline 2.5.2](https://developer.apple.com/app-store/review/guidelines/))

**Tablets and foldables.** Lists and thread sit side by side from 600 dp wide. This is needed at launch: on large screens, Android 16 [ignores an app's request to stay portrait](https://developer.android.com/about/versions/16/behavior-changes-16).

### Web app

- **Stack:** TypeScript, React, Vite, TanStack Router, Tailwind with our own tokens, accessible headless components. No server rendering for the app itself. The marketing site is separate.
- **Data:** the interface subscribes to local queries. Only streaming text lives in memory.
- **Streaming text:** finished blocks are parsed once and frozen. Only the last block is re-parsed, at most once per frame. Code colouring runs in a worker.
- **Long threads:** off-screen messages are virtualised, with browser find handled by our own in-thread search.
- **Installable:** a service worker caches the app so it opens offline.
- **In a phone browser** it works fully. Shared links open the app if it's installed.

### Later

Home screen widgets, Live Activities for long answers, and a desktop app with a global shortcut. Expo's widget library already covers the first two on iPhone. ([Expo](https://docs.expo.dev/versions/v58.0.0/sdk/widgets/))

## 16. Store rules

The full list, with owners and proof, is in `04-store-rules.md`. These shape the architecture itself:

| Rule | What it changes |
|---|---|
| Users can report an AI answer without leaving the app (Google) | A Report action on every answer, a `content_reports` table and a review queue |
| AI apps must prevent restricted content (Google) and filter it (Apple) | A safety check on the question before it is sent, and on the answer as it streams |
| Delete the account in the app and from a web page (Google) | A public deletion page that works without the app |
| Explicit permission before sharing personal data with third-party AI (Apple) | A `consents` record, checked by the server before any run |
| Web purchases must also be sold in the app; bought credit can't expire (Apple) | The purchase design in section 13 |
| Target Android 16, and support 16 KB memory pages (Google) | Every native library is checked in CI |
| Memory limits affect store visibility from February 2027 (Google) | The memory budget in section 4 |

## 17. Interfaces

| Call | Purpose |
|---|---|
| `WS /v1/workspaces/:id/sync` | Send and receive changes, including starting and stopping answers |
| `POST /v1/workspaces/:id/changes` | Send the same changes, with the same IDs, when a socket can't stay open |
| `GET /v1/runs/:id/events?offset=` | Read or resume an answer |
| `POST /v1/files` | Get an upload URL |
| `POST /v1/inbox` | Start a new thread from the share sheet, without opening the app. Needs an ID made on the device, and passes the same consent, safety and cost checks as Send |
| `POST /v1/devices` | Register a device for notifications; `DELETE` signs it out |
| `POST /v1/reports` | Report an answer |
| `POST /v1/purchases/:store` | Purchase events from Apple, Google and Stripe, with signatures checked |
| `DELETE /v1/account` | Delete everything, from the app or the public web page |
| `GET /v1/search?q=` | Server search for history not yet on the device |
| `POST /v1/shares`, `DELETE /v1/shares/:id` | Create or remove a public snapshot |
| `GET /v1/export` | Download everything |

The share sheet always starts a **new** thread, so it can't arrive out of order with changes waiting on the phone.

Errors share one shape: `code`, `message` (safe to display), `retryable`, `action`. Every input is checked against a schema that is shared with the client.

Run events are the same for all providers: `status`, `text`, `reasoning`, `tool_call`, `tool_result`, `citation`, `usage`, `blocked`, `error`, `done`.

## 18. Watching it in production

- One trace per answer, from tap to last token. It records timings, model, tokens and cost, never content.
- Phone dashboards: start time, late frames, memory, crashes and freezes, split by phone model and app version.
- Dashboards: message echo, our added delay, interrupted answers, sync backlog, estimate accuracy, cost per user.
- Alerts: crashes or freezes at half of Google's bad-behaviour level, interrupted answers above 1%, settlement failures, ledger differences above 0.5%, any cross-workspace access attempt.
- Product questions: how often Auto is overridden, how often compare leads to a kept answer, how often search ends in a click.

## 19. Testing

| Layer | Approach |
|---|---|
| Sync | Property-based: random changes, random disconnects, all devices must match |
| Tabs | Kill the leading tab in the middle of a write; nothing confirmed or queued is lost |
| Runs | Fake provider that stalls, fails and cuts off mid-sentence; kill each object at every step |
| Money | Totals always balance; parallel runs can't overspend; repeated messages never charge twice |
| Restore | Roll a workspace back; every device converges and deleted content stays deleted |
| Providers | Recorded responses in CI, a small live check daily |
| Auto | A fixed question set scored by blind comparison, run before each change |
| Phone lifecycle | Send then lock, kill during send, switch networks, low storage, restored phone, wrong clock |
| Phone and web pair | One account on a real phone and a browser, editing at the same time |
| Old apps | The last 12 months of releases against the current server |
| Interface | Main flows automated on iPhone, Android and web, including offline, VoiceOver, TalkBack and 200% text |
| Speed | Section 4 budgets enforced on the two reference phones and in CI, with a 100,000-message workspace |
| Store rules | An automated check for every rule in `04-store-rules.md` that can be automated |
| Security | A file of known injection attempts must never trigger a write action |

## 20. Build order

Each phase ends when its test passes, not on a date.

| Phase | Build | Done when |
|---|---|---|
| **0. Prove the risky parts** | Sync with phone and browser, resumable run, the native sender, the thread screen on a slow Android phone. Open the store developer accounts | Sync tests pass 10,000 random sequences. An answer survives locking the phone. Killing an app, tab or server object at any step loses no queued message and never charges twice. A 300-message thread scrolls within budget while text streams and the keyboard moves. Search meets its target at 100,000 messages. Rows per answer are measured. **If sync fails, use the online-only fallback in D2. If the thread screen fails, use the native fallback in D7** |
| **1. A chat we use daily** | Phone and web: sign-in, consent, threads, five models, streaming, editing, branches, search, offline, notifications, safety check, report an answer, block an account, delete account. Layouts adapt to foldables and tablets | We use it instead of T3 Chat on both phone and computer. The app is in Google's internal testing and TestFlight, and passes the store rules that apply so far |
| **2. The reasons to switch** | Auto, compare, differences and combine, receipts, "What the model saw", limits | New users can explain why a model was chosen and what it cost. Comparing is comfortable on a phone |
| **3. Keeping the work** | Projects, files, camera, native share extensions, dictation, outputs, web search, memory, import | Someone moves their history in and finds an old answer by searching, on their phone |
| **4. Open the doors** | Purchases in both stores and on the web, own keys, sharing, export, security review, polished tablet layouts. Google's closed test | Outside testers complete the main flows without help. Crashes, freezes and memory are within budget. Both stores approve the app |
| **5. Grow** | Live Activities, widgets, connected tools, code execution, suggested memories, large-file search, desktop app, shared workspaces | Ordered by what users ask for |

Design is needed from Phase 1. Phase 0 has almost no interface, so the two can run side by side. Each feature is built on the phone first, then on the web, and isn't done until both work.

### Repository

```
apps/mobile       Expo app for iPhone and Android
apps/web          React web app
apps/api          API Worker, Workspace and Account objects
apps/runner       Run object (deployed separately)
packages/protocol Shared types and schemas
apps/notifier     Push notifications
packages/sync     Tables, queries, outbox, shared by both apps
packages/db-native, packages/db-web
                  Database access for each platform
packages/models   Registry, adapters, Auto, cost estimates
packages/tokens   Design tokens for phone and web
packages/testing  Fake provider, sync simulator, question set
```

## 21. Risks

| Risk | Likelihood | Response |
|---|---|---|
| Sync takes more effort than planned | Medium | Phase 0 gate and a named fallback |
| The chat screen isn't smooth on cheap Android phones | Medium | Phase 0 gate on a real device, and a native fallback for that screen |
| Three platforms are too much for a small team | High | Shared core, one phone codebase, a strict version 1. Cut features before quality |
| A store rejects or removes the app | Medium | Rules built in from Phase 1, early internal testing, one person owns `04-store-rules.md` |
| Store fees erase the margin | Medium | Model it before fixing the price; the same price everywhere |
| Big AI companies' own apps are good enough | High | Win on choice, comparison, cost clarity and ownership, which a single-model company has little reason to offer |
| Free open-source apps already list many features | High | Win on speed and ease, not feature count |
| Auto picks badly and loses trust | Medium | Always show the reason, one-click override, ship only once it beats Balanced |
| Heavy users cost more than they pay | High | Money-based allowance, limits, own-key option |
| Tied to Cloudflare | Medium | Protocol, types and local database are portable; the three object types are the main tied parts |
| Provider changes terms or prices | High | Registry, two routes per major model where possible |

## 22. Decisions needed from you

1. **First audience.** I recommend developers and researchers who already pay for two or more AI tools.
2. **Price.** T3 Chat Pro is $8 and Raycast's AI plan is $16 a month. I recommend testing $12–16 with the allowance shown in dollars. This is a hypothesis, not a finding.
3. **Name.** Prism is only a placeholder. Settle it before creating the store listings, and check both stores as well as trademarks.
4. **EU data option at launch?** I recommend leaving it out. A real promise must also cover runs, accounts, files, Postgres, logs and every model provider, not only the workspace. The cost of waiting is that existing workspaces would have to be moved.
5. **Company or personal developer account?** I recommend a company account. Google makes new personal accounts run a [closed test with 12 people for 14 days in a row](https://support.google.com/googleplay/android-developer/answer/14151465) before launch.
6. **Starter credit.** New accounts need some balance to send a first message. I suggest $1, roughly 50 everyday answers, with limits against repeat sign-ups.
7. **Minimum age.** I recommend 18 and over at launch. It avoids the rules for younger users while age laws in several US states are still changing.

## 23. Not yet verified

Check these during Phase 0:

- Full-text search in Durable Objects at the sizes we expect.
- Markdown drawing, list and keyboard libraries together on the slow Android phone.
- How reliably each phone's background transfer delivers a message after the phone is locked.
- Sending to Apple's push service from Cloudflare Workers.
- On-device dictation quality and language coverage on both phones.
- Local database speed and tab handover in Safari, including when the leading tab is suspended.
- How often deployments or platform events interrupt a Run object in practice.
- What each provider bills when an answer is cut off.
- Whether a deleted object's 30-day recovery data is also removed.
- Current price, context size and retention terms for each launch model.
- How good and how fast the safety check is, and what it costs.
- Exact terms for reselling access to each provider, including minimum age and use of their names.
- Store fees for our account type and countries.
- T3 Chat's paid features, which I could not test.

## Sources

- [Durable Objects limits](https://developers.cloudflare.com/durable-objects/platform/limits/), [pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/), [WebSockets](https://developers.cloudflare.com/durable-objects/best-practices/websockets/), [location](https://developers.cloudflare.com/durable-objects/reference/data-location/), [code updates](https://developers.cloudflare.com/durable-objects/deployments/durable-objects-code-updates/)
- [Cloudflare Sandbox](https://developers.cloudflare.com/sandbox/)
- [Durable Streams](https://electric.ax/products/durable-streams), [TanStack resumable streams](https://tanstack.com/ai/latest/docs/resumable-streams/advanced.md), [PowerSync on chat apps](https://powersync.com/blog/most-ai-chat-apps-are-broken-sync-engines-are-the-fix)
- [Zero status](https://zero.rocicorp.dev/docs/status), [Zero offline behaviour](https://zero.rocicorp.dev/docs/connection#offline)
- [SQLite in the browser](https://sqlite.org/wasm/doc/trunk/persistence.md)
- [Anthropic prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)
- [OpenRouter provider routing](https://openrouter.ai/docs/guides/routing/provider-selection)
- [Model Context Protocol](https://modelcontextprotocol.io/specification)
- [Expo reference](https://docs.expo.dev/versions/latest/), [SQLite](https://docs.expo.dev/versions/latest/sdk/sqlite/), [notifications](https://docs.expo.dev/push-notifications/sending-notifications/), [background tasks](https://docs.expo.dev/versions/latest/sdk/background-task/)
- [How Vercel built the v0 iPhone app](https://vercel.com/blog/how-we-built-the-v0-ios-app)
- [Keyboard Controller chat guide](https://kirillzyusko.github.io/react-native-keyboard-controller/docs/guides/building-chat-app), [Enriched Markdown](https://github.com/software-mansion/enriched-markdown), [LegendList](https://legendapp.com/open-source/list/v3/overview/)
- [Apple review guidelines](https://developer.apple.com/app-store/review/guidelines/), [background pushes](https://developer.apple.com/documentation/usernotifications/pushing-background-updates-to-your-app)
- [Android vitals](https://developer.android.com/topic/performance/vitals), [Android 16 changes](https://developer.android.com/about/versions/16/behavior-changes-16)
- [T3 Chat FAQ](https://t3.chat/faq)
- [Raycast AI](https://www.raycast.com/core-features/ai)
