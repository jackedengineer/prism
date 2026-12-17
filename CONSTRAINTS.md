# Quality bar

These are enforced, not aspirations. Lowering one needs a written reason in the pull request.

## Code

- TypeScript `strict`, `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes` stay on. No `any`, no `@ts-ignore`, no `biome-ignore` without a comment explaining why.
- Every wire shape is a Zod schema in `packages/protocol`, validated on both sides. No hand-written duplicate types.
- No test is skipped, deleted or weakened to make CI pass.
- Every behaviour change ships with a test that would fail without it.

## Data and safety

- Messages never change once written. A finishing answer never moves a thread's open end.
- The same change or run id applied twice has the effect of once.
- Money is whole micro-dollars.
- Logs, metrics and traces never contain message text, titles, drafts or credentials. A test guards this.
- Metric labels come from small fixed sets only. Never user, workspace, thread or run ids.

## Speed (architecture §4; enforced as each piece is built)

| Budget | Target |
|---|---|
| Own message visible after Send | < 50 ms p95 |
| Change visible on another device | < 500 ms p95 |
| Added delay before first token | < 150 ms p95 |
| Web first-load JavaScript | < 250 KB compressed |
| Phone download size | < 60 MB |

## Operations

- Every request, change and answer logs a structured event with a trace id and entry point.
- Every alert is symptom-based and links to a section of `docs/runbook.md`.
