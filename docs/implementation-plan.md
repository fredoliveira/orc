# Orc — implementation plan

Companion to [orc-spec.md](orc-spec.md). This document covers how to build the system the spec describes: stack choices and a sequenced set of milestones, each ending in a demonstrable slice.

---

## Stack

### Backend + CLI: TypeScript

Lets us share Zod schemas for the artifact shape, composed-context format, and API types across server, CLI, and frontend — and those *are* the contracts the system rises and falls on. Anthropic SDK is first-class. `child_process` / `execa` handle external-command execution.

### Web server framework: Hono or Fastify

Both are fast, simple, type-safe. Hono is slightly newer and more ergonomic; Fastify is more battle-tested. Either works.

### Database: PostgreSQL with JSONB for artifacts

Index into `artifact->'checks'` and `artifact->'transitions'` for metrics queries. No second source of truth — the artifact is the system of record (per spec §4.3).

### ORM: Drizzle

TypeScript-native, plays well with JSONB, lighter than Prisma. Most queries are simple and the JSONB work is what matters; a heavy ORM gets in the way.

### Frontend: Vite + React + TailwindCSS + shadcn/ui

Next.js is overkill for an internal-shaped control tower. shadcn gives polished defaults without designing every component. For Kanban: `dnd-kit` (lighter than react-beautiful-dnd, actively maintained).

### LLM: Anthropic SDK

Default to `claude-sonnet-4-6` for judge calls. Drop to `claude-haiku-4-5` if cost becomes an issue. Use **prompt caching** for the project-context portion of every judge call — it's identical across every check on the same project, so caching is essentially free wins.

### CLI: TypeScript + `commander`

Same repo as the API so it imports the shared schemas directly.

### Repo layout (pnpm workspaces)

```
apps/api             # Hono/Fastify server
apps/web             # Vite React app
apps/cli             # commander CLI
packages/shared      # Zod schemas, types, domain functions (pure)
packages/guardrails  # Built-in check implementations + registry
```

The pure domain (composition function, transition state machine, artifact shape) lives in `packages/shared` with zero runtime dependencies. Everything else imports it. This makes the domain trivially testable and the rest replaceable.

---

## Milestones

Six vertical slices. Each ends with something demonstrable; no milestone is purely infrastructure.

### M1 — Domain + storage + API skeleton

**Goal:** A task can be created in a project and moved through the default lanes via API. No guardrails, no UI, no agents yet.

**Build:**

- Zod schemas for Project, Lane, Task, Skill, and the artifact (stamp `artifact_version: 1`).
- Composition function: project + lane + task → composed-context string. Deterministic, byte-stable for the same inputs.
- Transition state machine: encode the allowed transitions, reject the rest at the API layer.
- Postgres schema via Drizzle migrations: `projects`, `lanes`, `tasks` (with `artifact` as JSONB).
- API endpoints: `POST /projects`, `POST /tasks`, `POST /tasks/:id/transition`, `GET /tasks/:id` (returns task + composed context + token count).
- Append-only enforcement: trigger or service-layer guarantee that artifact entries are never mutated in place.
- Tests: property tests for composition determinism; an integration test walking a task Backlog → Done.

**Done when:** you can `curl` a task through the full default lifecycle and inspect its artifact.

---

### M2 — Guardrail engine + first check + retry loop

**Goal:** The transition pipeline runs checks, appends results to the artifact, blocks tasks on failure, and the full retry loop works end-to-end via API.

**Build:**

- Guardrail interface: single function shape — `(composedContext, taskArtifact, config) → { result, details }`.
- Registry: name → implementation map. Built-ins register themselves at startup.
- `summary-present` as the first built-in check.
- Wire transitions to evaluate exit criteria of the source lane and entry criteria of the destination lane.
- Append check entries to the artifact. Flip `task.status` to `blocked` on fail.
- Implementation submission endpoint: appends to `artifact.implementations`.
- **Server-side run snapshot.** When a task is claimed for a run, freeze the composed context server-side and return a run handle. Subsequent reads under that handle return identical bytes regardless of edits to project / skills / lane meanwhile. This is how spec §3's "context locked per agent run" rule is enforced — don't trust client-side caching.

**Done when:** an API consumer can submit an empty-summary implementation, see the check fail in the artifact, submit a real one, see it pass, and the task advances.

---

### M3 — Web control tower (read + minimal write)

**Goal:** Orc looks like a product. Kanban board, task drawer, draggable transitions.

**Build:**

- Vite + React + Tailwind + shadcn scaffolded.
- Kanban view: columns from lanes, cards from tasks, status indicator.
- Task drawer: renders the artifact (implementations, checks, transitions) and the composed context with token count.
- Drag-and-drop transitions via the API.
- Polling for updates is fine here; SSE / websockets can come later.

**Done when:** you can show someone the running system and they immediately understand what it does.

---

### M4 — Full v1 guardrail registry + project / lane authoring UI

**Goal:** All built-in checks usable; the control tower is where lanes and skills are authored.

**Build the remaining v1 checks:**

- `summary-completeness` — first LLM-judge implementation. Use prompt caching for project context. Ship an eval suite of ~20 hand-curated cases.
- `no-secrets-in-diff` — regex / entropy patterns.
- `tests-pass` — define how test results enter the artifact (probably a field in the implementation entry the submitting agent populates).
- `no-disallowed-deps` — requires a project-level disallowed list. Pick the simplest representation that works: extra field on Project, parsed from project context, or new top-level Policy entity. Vote: simple field on Project for v1, then iterate.
- `external-command` — with required timeout (default ~10 min), bounded output capture (~8KB, truncate from the middle so start and end survive), explicit working-directory contract.

**Build the authoring UI:**

- Project context editor (textarea + token count).
- Skill CRUD with markdown editor.
- Lane configuration: attach skills, attach criteria with config, set the tool whitelist.

**Done when:** a non-builder can configure a real project end-to-end through the UI.

---

### M5 — CLI + agent integration story

**Goal:** Coding agents (Claude Code, Codex, etc.) can pick up a task, implement, submit, retry.

**Build:**

- CLI commands: `orc tasks list`, `orc tasks get <id>` (returns composed context + artifact, opens a run handle), `orc tasks submit <id>` (appends an implementation entry), `orc tasks transition <id> --to <lane>`, `orc tasks artifact <id>`.
- The CLI is the canonical agent surface. Document the equivalent HTTP endpoints separately for non-CLI consumers.
- End-to-end demo: a Claude Code session driven by a skill that says "use the `orc` CLI to claim a task, implement it, submit, handle failure feedback."

**Done when:** a Claude Code agent (or you mimicking one) can run a real task through the system without a human except for moving Backlog → Implementation.

---

### M6 — Metrics, observability, deploy

**Goal:** Operationally credible.

**Build:**

- Metrics views in the control tower: cycle time, blocked time, retries, pass rate by lane and by guardrail.
- JSONB indexes for the queries the metrics views actually run.
- Structured logging (Pino) with task id + run id on every line.
- OpenTelemetry traces — especially for transition attempts and LLM-judge calls.
- Dockerfile, docker-compose for local. Minimal deploy target (Fly.io or Railway is fine for v1).
- Backup / restore story for Postgres.

**Done when:** you can hand someone the repo and they can run a meaningful workload through it.

---

## What not to do in any of these milestones

These are all real concerns, but they're deferred per the spec or by sound v1 judgment. Don't pre-plumb them.

- **Plugin system for third-party guardrails.** The registry + `external-command` covers v1.
- **Auth / users / RBAC.** Deferred. Deploy to a private network and put a workspace shared-secret on the API as a placeholder.
- **Workflow editor UI for arbitrary lane topologies.** Lanes are configurable via API; a visual builder waits.
- **Migration tooling for the artifact format.** Stamp it `version: 1`; cross that bridge when you actually need to.
- **Multi-org / multi-tenant anything.** Single workspace until that becomes a real constraint.
- **Dedicated cross-task audit view.** The task drawer is the audit trail in v1 (spec §5.1).
- **External task sync (Linear, Jira).** v1 tasks are native (spec §7 "Out of scope").

---

## Durable surfaces — pin these early

A few things in this plan are expensive to change later. Treat them with extra care from M1:

- **The artifact format.** Once tasks exist with artifacts in this shape, you can't reshape it casually. Validate every read/write against the Zod schema. Stamp `artifact_version`.
- **The composed-context output.** Agents will be built against this exact byte sequence. Version it the same way. Property-test that same inputs → identical output.
- **The transition state machine.** Encode allowed transitions explicitly. Don't let "checks passed" silently mean "any move is allowed."
- **Append-only invariant on the artifact.** Enforce at the storage layer. If the application can mutate entries in place, someone will "fix" things by hand and corrupt the audit story.
