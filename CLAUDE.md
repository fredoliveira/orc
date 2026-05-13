# Working on Orc

Security-oriented orchestration for AI-native engineering. Compose project + lane + task context, gate transitions on guardrails, drive everything from a Kanban-style control tower.

## Where the documentation lives

- [`docs/orc-spec.md`](docs/orc-spec.md) — **source of truth for the design.** Read this first if anything feels load-bearing.
- [`docs/implementation-plan.md`](docs/implementation-plan.md) — milestone-by-milestone build history. The plan is now historical; current state can diverge (the CLI it describes in M5 was removed in favour of an in-drawer submit form + the agent driver).
- [`README.md`](README.md) — install / migrate / seed / run.

## Workspace layout

```
apps/api          Hono server + Drizzle (Postgres) + seed
apps/web          Vite + React control tower
apps/agent        Node script that drives Claude through Orc's HTTP API
packages/shared   Zod schemas, IDs, composed-context renderer, transition state machine
packages/guardrails  Built-in checks + the summary-completeness LLM judge
```

Pure domain (composition, transitions, artifact shape) lives in `packages/shared` with no runtime deps. Everything else imports it.

## Conventions

- **Conventional commits, atomic.** One logical change per commit. `feat(api):`, `fix(agent):`, `chore(seed):`, etc.
- **Tests colocated** as `*.test.ts` next to the file under test (run with `bun test`). LLM-judge evals are `*.evals.ts` so they don't run on `bun test` (cost) — Bun's runner only auto-discovers `*.test.*` / `*.spec.*`. Run evals via `bun run --filter @orc/guardrails test:evals` with `ANTHROPIC_API_KEY` set.
- **No CLAUDE-attribution magic.** Commits get a `🤖 Generated with [Claude Code]` + `Co-Authored-By: Claude` trailer; nothing else.

## Gotchas

- **Durable surfaces** (plan §"Durable surfaces"): the artifact shape (`artifact_version`), the composed-context byte sequence (`COMPOSITION_VERSION`), and the transition state machine. Agents are built against these — change them deliberately, never casually.
- **`apps/api/sandbox/`** is gitignored runtime state, owned by `db:seed`. The agent driver writes there; lane `external-command` checks shell out against it.
- **`.env` at the repo root** is gitignored. `ANTHROPIC_API_KEY` lives there. The agent driver and `summary-completeness` guardrail both load it.
- **zod/v4 in `apps/agent`** — the Anthropic SDK's `betaZodTool` uses `zod/v4` at runtime but its TS types are still pinned to `zod` (v3). The driver imports from `zod/v4` and casts `inputSchema` through a small `asInputSchema` helper. Don't be tempted to "fix" the import.
- **Append-only artifact.** Service-layer guarantee, not a DB trigger. Never mutate existing implementations / checks / transitions entries — always push new ones.
- **`db:seed` wipes everything** via `TRUNCATE ... CASCADE`. Safe for the dev DB (port 5432, user `orc`); a footgun if `DATABASE_URL` ever points somewhere real.
- **Bun runs TS directly.** No `tsx`, no `vitest`. Tests import from `bun:test`. `apps/api/bunfig.toml` preloads the dotenv setup file the same way the old `vitest.config.ts` did. `bun run --filter '<pkg>' <script>` is the workspace-aware runner.

## What to read when you're stuck

In rough order of usefulness for "what does this thing actually do":

1. `docs/orc-spec.md` §3 (composable context) and §4 (model).
2. `packages/shared/src/compose.ts` — the byte-stable composition function. Snapshot test pins its output.
3. `apps/api/src/domain/tasks.ts` — `requestTransition` is where guardrails meet the state machine.
4. `apps/agent/src/main.ts` — single file, the end-to-end loop from the agent's side.
