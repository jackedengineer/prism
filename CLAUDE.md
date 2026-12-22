# Working in this repository

Read `docs/02-architecture.md` before changing sync, runs or storage. `CONSTRAINTS.md` is the quality bar; `tasks/plan.md` and `tasks/todo.md` track the current step.

- pnpm workspaces. `pnpm check` (types and lint) and `pnpm test` must pass before every commit.
- Packages export TypeScript source directly (`exports: ./src/index.ts`); there is no build step for libraries.
- Wire types live only in `packages/protocol`. Import them; don't redeclare them.
- Client logic shared by web and phone lives in `packages/client` and uses no browser or native APIs; each app passes in its platform parts (storage, database, error reporting).
- Log with `@prism/observability`: stable dotted event names (`sync.applied`), ids and timings only, never content. Pass a trace context across every Worker and object call.
- Tests sit next to code as `*.test.ts`. Worker and Durable Object tests run inside workerd through `@cloudflare/vitest-plugin`, not with mocks.
- Write the failing test first.
