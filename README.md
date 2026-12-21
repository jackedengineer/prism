# Prism

An AI workspace for people who use several models: ask once, get the best answer, keep the work. Phone first (iPhone and Android), with a web app that stays in sync. "Prism" is a placeholder name.

## Documents

- [`docs/01-t3-chat-teardown.md`](docs/01-t3-chat-teardown.md): hands-on teardown of T3 Chat, the evidence behind the plan
- [`docs/02-architecture.md`](docs/02-architecture.md): technical architecture and build order
- [`docs/03-design-brief.md`](docs/03-design-brief.md): brief for the design work (direction chosen: Strands)
- [`docs/04-store-rules.md`](docs/04-store-rules.md): Google Play and App Store requirements, by build phase

## Running it locally

Needs Node 22, pnpm 10 and Docker (or any Postgres 16 on port 5432 with user and password `prism`).

```sh
pnpm install
docker compose up -d                      # Postgres for accounts: prism_dev and prism_test
pnpm db:migrate                           # apply apps/api/migrations to prism_dev
cp apps/api/.dev.vars.example apps/api/.dev.vars
cp apps/runner/.dev.vars.example apps/runner/.dev.vars
pnpm -F @prism/api dev                    # API and runner Workers on :8787
pnpm -F @prism/web dev                    # web app on :5173
pnpm check && pnpm test                   # before every commit
```

The API tests empty and migrate `prism_test` themselves. Point them elsewhere with `PRISM_TEST_DATABASE_URL`.
