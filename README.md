# Orc

Security-oriented orchestration for AI-native engineering. See [docs/orc-spec.md](docs/orc-spec.md) for the design and [docs/implementation-plan.md](docs/implementation-plan.md) for the milestone history.

## Prerequisites

- Node 22+ and pnpm 10
- Postgres reachable on `localhost:5432` with user `orc`, password `orc`, database `orc`. Either a local install (e.g. `brew services start postgresql@18` + `createuser -s orc` + `createdb -O orc orc` + set the password) or `docker compose up -d postgres` if you have Docker.
- An `ANTHROPIC_API_KEY` in `.env` at the repo root — required by the agent driver and the `summary-completeness` guardrail. The file is gitignored.

## Install

```sh
pnpm install
```

## Database

```sh
pnpm --filter @orc/api db:migrate     # apply migrations
pnpm --filter @orc/api db:seed         # wipe + seed the Hello World demo
```

Reseed any time to reset the database and sandbox to a known state.

## Run

Three independent processes; start the ones you want:

```sh
pnpm --filter @orc/api start           # HTTP API on :3001
pnpm --filter @orc/web dev             # control tower on :3000
pnpm --filter @orc/agent start         # autonomous agent driver (one-shot)
```

Open <http://localhost:3000> to drive tasks by hand. Run the agent to watch Claude pick up the seeded tasks and walk them through to Done. The agent works against the live API — the API must be running.

## Layout

```
apps/api          Hono server + Drizzle schema + seed
apps/web          Vite + React control tower
apps/agent        Node script that drives Claude through Orc's API
packages/shared   Zod schemas, IDs, composed-context renderer, transition state machine
packages/guardrails  Built-in checks + LLM-judge
```
