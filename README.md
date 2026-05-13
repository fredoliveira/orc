# Orc

Security-oriented orchestration for AI-native engineering. See [docs/orc-spec.md](docs/orc-spec.md) for the design and [docs/implementation-plan.md](docs/implementation-plan.md) for the milestone history.

## Prerequisites

- [Bun](https://bun.sh) 1.1+ (runs TypeScript directly, replaces Node + pnpm + tsx + vitest in one binary).
- Postgres reachable on `localhost:5432` with user `orc`, password `orc`, database `orc`. Either a local install (e.g. `brew services start postgresql@18` + `createuser -s orc` + `createdb -O orc orc` + set the password) or `docker compose up -d postgres` if you have Docker.
- An `ANTHROPIC_API_KEY` in `.env` at the repo root — required by the agent driver and the `summary-completeness` guardrail. The file is gitignored.
- A `DATABASE_URL` (and optional `PORT`) in `apps/api/.env` — copy from the example:

  ```sh
  cp apps/api/.env.example apps/api/.env
  ```

  The defaults match the local Postgres above. The file is gitignored.

## Install

```sh
bun install
```

## Database

```sh
bun run db:migrate                       # apply migrations
bun run db:seed                          # wipe + seed the Hello World demo
```

Reseed any time to reset the database and sandbox to a known state.
(Both forward to the `@orc/api` workspace; `bun run --filter @orc/api db:seed` still works if you prefer being explicit.)

## Run

Three independent processes; start the ones you want.

The common case — API + control tower in one terminal, with prefixed output and Ctrl-C propagating to both:

```sh
bun run dev                              # @orc/api on :3001 + @orc/web on :3000
```

Or individually:

```sh
bun run --filter @orc/api dev            # HTTP API on :3001 (with --watch)
bun run --filter @orc/web dev            # control tower on :3000
bun run --filter @orc/agent start        # autonomous agent driver (one-shot)
```

Open <http://localhost:3000> to drive tasks by hand. Run the agent to watch Claude pick up the seeded tasks and walk them through to Done. The agent works against the live API — the API must be running.

## Tests

```sh
bun test                                  # all workspaces
bun run --filter @orc/api test            # one workspace
bun run --filter @orc/guardrails test:evals   # LLM-judge evals (needs ANTHROPIC_API_KEY, costs $)
```

## Layout

```
apps/api          Hono server + Drizzle schema + seed
apps/web          Vite + React control tower
apps/agent        Bun script that drives Claude through Orc's API
packages/shared   Zod schemas, IDs, composed-context renderer, transition state machine
packages/guardrails  Built-in checks + LLM-judge
```
