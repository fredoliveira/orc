# Orc — security-oriented orchestration for AI-native engineering

## 1. What it is

Orc is a workflow and control system for engineering teams where AI agents plan, implement, review, and ship most of the software. It organizes the lifecycle of AI-produced work into stages with explicit guardrails at each handoff, and gives teams a control tower for visibility, explainability, and intervention.

Think: **Linear for product security in an AI-native team** — not a scanner bolted on at the end, but the system that organizes how work moves and what "safe progress" means at every step.

## 2. Why it exists

When humans write less code and review less code, security cannot live at the end of the pipeline. The risk is no longer just "bad code" — it is **loss of explainability and control**. Teams need a way to keep work understandable and governable as it flows through autonomous execution.

Orc is positioned as a **copilot and control tower**. It should make teams feel they can ship faster with AI, but also with confidence.

---

## 3. The core idea: composable context

Orc's central mechanism is **composable context**. Everything else in the product is a surface on top of it.

A task is evaluated and progressed within a context composed of three layers:

```
effective_context(task) = project_context + lane_context + task_context
```

- **Project context** — *what is being built.* A plain-text description of the project: what it does, who it's for, anything an agent would want to know to operate well in it. The stable backdrop every task inherits; evolves slowly. Security policies and enforcement rules **do not live here** — they live in lanes.
- **Lane context** — the stage-specific frame. What this lane is for, what a task needs to enter, what it must produce to leave (**exit criteria**), the **skills** the operating agent inherits (lane-specific instructions and judgment), the **tools** it is allowed to use, and the guardrails that run on transition. This is where security lives: in the skills an agent has at each stage, the tools available, and the exit criteria that gate progress.
- **Task context** — the task itself. Description, plus the task's artifact: every implementation attempt, every check run, every transition.

Every actor that touches a task — an implementing agent, a reviewing agent, a guardrail, a human reading the card — operates on the **composed** context, not just the task description.

### Why this matters

- An implementing agent sees *what is being built* (project), is equipped with the right skills and tools for its current stage (lane), and knows what it needs to produce (task). Security is not a separate dimension the agent has to remember — it shows up as the skills and exit criteria of whichever lane it is operating in.
- A guardrail at the Review lane evaluates the task against the lane's exit criteria (e.g. no disallowed deps, auth-path tests required), using the project as background — without each task re-specifying any of it.
- A reviewer reading a card sees what changed, what the lane was supposed to enforce, and what the product actually is — in one view.
- Teams configure rules once at the layer where they belong (project for "what we're building", lane for "what good looks like at this stage"). Tasks inherit. No duplication, no drift.

This is the unit of design. The Kanban board, CLI, and agent integrations are surfaces on top of this model — they exist to read, write, and act on composed context. If you get composable context right, the surfaces follow.

### Design implications

- **Project and lane context must be first-class, editable objects** — not a settings page footnote.
- **Composed context must be queryable** — guardrails ask "what does this project consider a disallowed dependency?", agents ask "what does this lane expect me to produce?"
- **Context is locked at the start of each agent run.** When an agent picks up a task, it composes context once and operates against that snapshot for the duration of the run. Subsequent edits to project context, skills, tools, or criteria do not reach into the running task — they take effect on the *next* run or the next transition evaluation. History is never rewritten retroactively.
- **Tasks carry only what is task-specific.** If something belongs to every task in the project or every task in the lane, it lives there.
- **No size budget.** Orc hands the full composed context to the agent. Truncation, summarization, and prompt-window management are the agent runtime's concern, not Orc's. The control tower surfaces the token count for visibility, but does not enforce a limit.

---

## 4. Model

### 4.1 Project

A project owns:
- **project context** — a plain-text description of what is being built
- an ordered set of **lanes** (the lifecycle its tasks flow through)

User and membership concerns are deferred for v1 (single workspace).

### 4.2 Lanes

A project's lanes form an ordered lifecycle. Default lanes:

1. **Backlog** — captured but not yet started. Tasks must be explicitly moved out (typically by a human) to begin implementation.
2. **Implementation** — an agent is working on it.
3. **Review** — implementation is submitted; lane guardrails and reviewers evaluate it.
4. **Done** — shipped or otherwise concluded.

This is intentionally minimal. Heavier lifecycles (separate validation, ready-to-ship, staging gates) are easy to add per project, but a four-lane default keeps the mental model small and makes Orc feel light on day one.

Each lane carries:
- purpose
- **entry criteria** (what a task must satisfy to enter)
- **exit criteria** (what a task must satisfy to leave — this is where most security and quality requirements are expressed)
- **skills** — references to reusable skill documents (see below) that any agent operating in this lane inherits
- **tools** — bare capability identifiers (e.g. `bash`, `read_file`, `web_search`) the agent runtime is allowed to use in this lane

Each criterion is an **executable check** (the spec calls these *guardrails*; see 4.4). The lane's criteria *are* its guardrails — there is no separate guardrail set to configure.

Lanes are configurable per project. v1 ships the default lane set above; a lane editor for arbitrary topologies is post-MVP.

#### Skills vs. tools vs. guardrails

Three distinct mechanisms, easy to confuse:

- **Tools** are the agent runtime's basic capabilities — `bash`, `read_file`, `write_file`, `web_search`, etc. Orc whitelists which ones a lane allows; the implementations belong to the agent (Claude Code, Codex). Orc does not define tool schemas.
- **Skills** are reusable markdown documents that teach the agent *how* to accomplish things in a given lane — including how to invoke specialized utilities (a SAST scanner, a linter) via the basic tools. Skills are top-level objects; lanes reference them.
- **Guardrails** are checks Orc itself runs on lane transitions. The agent does not call them. Even if a check feels "tool-shaped" (e.g. SAST), it can land as either a skill (run by the agent during work) or a guardrail (run by Orc on transition) — two different mechanisms for two different purposes.

### 4.3 Task

The unit of work. A task carries:
- id, title, description
- current lane
- status (`active` | `blocked` — a blocked task is still in a lane but failed to satisfy its criteria and cannot proceed without intervention)
- **artifact** — a structured, append-only document holding everything that has happened to the task (see below)
- created_at, updated_at

A task's effective context is computed on demand by composing its project + current-lane + own context.

In this initial spec, tasks are assumed to be conducted by agents. Ownership, human assignment, and override flows are deferred — they are real concerns, just not load-bearing for proving the core mechanism.

#### The task artifact

Each task has one **artifact**: a structured JSON-shaped document, append-only, that captures the full story of the task — implementation attempts, check runs, lane transitions. It is the system of record. Nothing about a task's progress lives outside it.

Shape (sketch):

```json
{
  "task_id": "tsk_01H...",
  "implementations": [
    {
      "attempt": 1,
      "submitted_at": "2026-05-12T14:02:00Z",
      "diff_ref": "gh:org/repo@a1b2c3d",
      "summary": "Adds RBAC middleware to admin routes; new role table; tests for admin-only paths.",
      "files_touched": ["app/middleware/rbac.ts", "..."]
    }
  ],
  "checks": [
    {
      "guardrail": "no-disallowed-deps",
      "lane": "review",
      "result": "fail",
      "evaluated_at": "2026-05-12T14:03:11Z",
      "details": "libfoo@1.2.3 is on this project's disallowed list (CVE-2025-1234). To pass: replace or upgrade."
    },
    {
      "guardrail": "tests-pass",
      "lane": "review",
      "result": "pass",
      "evaluated_at": "2026-05-12T14:03:14Z",
      "details": "147 tests passed."
    }
  ],
  "transitions": [
    { "from": "backlog", "to": "implementation", "at": "2026-05-12T13:50:00Z" },
    { "from": "implementation", "to": "review", "at": "2026-05-12T14:02:30Z", "blocked_by": ["no-disallowed-deps"] }
  ]
}
```

Why this shape:

- **Agent input on retry.** The agent reads the artifact and sees what it tried, what failed, and what to change. No external state to reconcile.
- **One renderable surface.** The UI maps directly to the artifact — the task drawer is essentially a styled view of the JSON.
- **No parallel tables to keep in sync.** What used to be `GuardrailResult` and `StageTransition` entities are now substructures inside one document.
- **Readable by humans.** A senior engineer can open the raw artifact and follow the full trail without joining tables.

### 4.4 Guardrails

A **guardrail** is a check that runs on a lane transition (e.g. `no-disallowed-deps`, `tests-pass`, `summary-completeness`). Check implementations live in code — there is no separate "guardrail" table. A lane configures which checks to run by listing them in its `entry_criteria` and `exit_criteria`, optionally with per-criterion config. The same check can appear in multiple lanes with different configs.

When a task transitions, each configured check evaluates the task against its effective context and appends a **check entry** to the task's artifact:

- **result** — `pass` or `fail`
- **details** — what the check produced: explanation, evidence (diff snippets, scan output, links), and what would need to change to pass. Read directly by the operating agent on retry.

Entry guardrails run when a task enters the lane; exit guardrails run when it tries to leave. Every attached criterion is blocking by definition: if it weren't blocking, it wouldn't be a criterion. Soft signals belong in metrics, not in criteria.

#### Remediation is in-task

When a guardrail fails, Orc does **not** spawn a follow-up task. The original task stays in its current lane with status `blocked`. The operating agent retries using the task artifact as input — reading what was tried, what failed, what to change — and the loop continues until all criteria pass, or the agent gets stuck, at which point the task sits blocked and waits for a human.

This keeps each task self-contained: one task in, one task out. It also means the artifact must be good enough for the agent to act on without external context — making the artifact a real design surface, not an afterthought.

#### v1 guardrails

Two distinct things: what's *available* in the v1 check registry, and what's *attached by default* on the default lane set.

**Available checks (registry):**
- `summary-present` — most recent implementation attempt has a non-empty summary
- `summary-completeness` — summary covers what changed / why / impact (configurable required sections)
- `tests-pass` — attached test artifact is green
- `no-disallowed-deps` — no new dependencies match the project's disallowed list
- `no-secrets-in-diff` — no secret patterns in the diff
- `external-command` — runs a shell command and reports the result (see "External-command guardrails" below)

**Attached by default:**
- Backlog → Implementation: nothing (human-initiated)
- Implementation → Review: `summary-present`
- Review → Done: nothing (manual transition)

The default is deliberately bare. It demonstrates the loop end-to-end (check runs on transition, result lands in the artifact, agent reads and responds) without imposing a quality bar. Users attach the blockers they actually want via the control tower.

A taxonomy for guardrails is premature — better to see what shape they take after running real tasks through the system.

Velocity signals (time blocked, retries, cycle time, throughput) are metrics, not guardrails — surfaced on the control tower alongside guardrail pass rates.

#### Guardrail implementations

Some checks are deterministic by nature (`tests-pass`, `no-disallowed-deps`, `no-secrets-in-diff`). Others are judgment-shaped (`summary-completeness`, future explainability checks) and ship as **LLM-judge guardrails**: a small LLM call that receives the task's composed context plus the check's specific instructions and returns pass/fail with reasoning that becomes the check entry's `details`.

LLM-judge guardrails fit cleanly because they consume the same composed context every other actor in Orc does — the check becomes another participant in the composable-context model. Non-determinism is an accepted trade-off: agents in Orc are not adversarial, so the alternative (brittle heuristics that can be gamed by inserting the right header) would cost more than it would buy.

#### External-command guardrails

For checks that aren't built into Orc — custom linters, SAST tools, corporate dependency policies — the `external-command` guardrail shells out. Config:

- `command` (string) — the shell command to run

Orc runs the command in the task's working directory. **Exit code 0 = pass, non-zero = fail.** The combined stdout+stderr (truncated to a sensible cap) becomes the check entry's `details`, so the failing tool's output surfaces directly to the operating agent.

Example attachment on a Review exit:

```json
{ "guardrail": "external-command", "config": { "command": "npm run lint" } }
```

This covers most existing tools without needing a plugin API. Timeouts, configurable expected exit codes, and structured-output parsers can be added later if real friction shows up.

### 4.5 What a failed check entry looks like

A good failed-check entry identifies the lane and guardrail, says why it failed against what part of the composed context, points at the evidence, and states what would change the outcome. It is written for the next agent run (and the human reading the card), not for a log file.

Rendered example (from the artifact's `checks` stream):

> **Review failed — `no-disallowed-deps`.** The implementation introduced `libfoo@1.2.3`, which appears in this project's `disallowed-deps` policy (CVE-2025-1234). To pass: replace or upgrade the dependency, then retry.

If an agent can't act on a check's `details` field, the guardrail is under-specified. The quality of these entries is what makes the system feel collaborative instead of punitive.

---

## 5. Product surface

### 5.1 Control tower (web) — primary surface

A Kanban board where:
- columns are lanes
- cards are tasks
- card state reflects current guardrail results
- a task drawer renders the task artifact (implementations, checks, transitions) alongside the composed context, including its current token count
- failures are explained inline with remediation
- project context and lane context are editable here
- metrics live here (cycle time, blocked time, retries, throughput, guardrail pass rate by lane)

The control tower is also where project context and lane context are **authored**. This is non-trivial UX — these objects are the substrate everything else runs on, and they must be easy to keep current.

### 5.2 CLI and agent integration — thin surfaces

These let engineers and coding agents (Codex, Claude Code, etc.) interact with Orc without leaving their environment. They are **thin reads/writes against the composable-context model** — not separate products.

The surface needs to be able to:
- fetch a task with its full composed context
- append an implementation attempt to the task artifact
- request a guardrail evaluation
- retrieve failure explanations in structured form
- request a lane transition

Specific CLI command names, agent tool schemas, and IDE integration details are **deferred until the model is solid**. The previous version of this spec over-designed the CLI before the underlying model was stable; that is the wrong order.

---

## 6. Principles

- **Configure context at the layer it belongs to.** Project rules in the project. Lane rules in the lane. Task content in the task. Never duplicate.
- **Explainability is a first-class feature.** A blocked task whose artifact doesn't tell the next agent what to change is a bug.
- **Guardrails at every handoff, not only at the end.**

---

## 7. MVP

### Goal

Prove that composable-context-driven lifecycle control improves explainability and visibility for AI-driven work without slowing teams down.

### In scope

- Project + lane + task model with composed-context resolution
- Default lane set: Backlog → Implementation → Review → Done
- Editable project context and lane context (web)
- Guardrail engine running on lane transitions — v1 categories: security, explainability, process
- Failure explanations with remediation
- Web control tower: Kanban + task drawer + context editors + basic metrics
- Thin CLI + agent API for fetch / submit / evaluate / transition

### Out of scope (v1)

- Deep IDE integration
- Lane editor for arbitrary topologies
- Multi-org governance
- Compliance framework mappings
- Autonomous deployment control
- Agent-to-agent security workflows
- Cross-project task flows
- External task sync (Linear, Jira, GitHub Issues) — v1 tasks are created natively, via the control tower, CLI, or API
- Dedicated cross-task audit view — in v1 the task drawer (which renders the full artifact) serves as the audit trail; a filtered audit dashboard comes later

---

## 8. Data model (draft)

This is the first durable thing in Orc — everything else is a surface over it. The goal is to capture exactly what the spec depends on, no more.

### Project
- id, name
- context (plain text — a description of what the project is about)
- created_at, updated_at

### Lane
- id, project_id, name, order
- purpose
- entry_criteria (ordered list of check specs — see below)
- exit_criteria (ordered list of check specs)
- skill_refs (ordered list of Skill ids — the lane inherits these skill documents)
- tools (list of bare tool identifiers the agent runtime may use, e.g. `bash`, `read_file`)

A **check spec** is either a bare check name (string) or `{ guardrail, config }` when a particular usage needs parameters. Available check names refer to built-in implementations in code (`no-disallowed-deps`, `tests-pass`, `summary-completeness`, etc.) — there is no separate Guardrail table.

### Skill
A reusable markdown document teaching an agent how to accomplish something in a given lane (e.g. "how to write safe RBAC code," "how to run the SAST scanner and interpret its output"). Skills are top-level objects; lanes reference them.

- id, name
- content (markdown)
- created_at, updated_at

### Task
- id, project_id, current_lane_id
- status (`active` | `blocked`)
- title, description
- artifact (structured JSON document — see below)
- created_at, updated_at

### Task artifact (held in `Task.artifact`)

Three append-only streams. No separate tables; this is the system of record.

**`implementations[]`** — each entry:
- attempt (monotonic int)
- submitted_at
- diff_ref
- summary
- files_touched

**`checks[]`** — each entry:
- guardrail (check name, e.g. `no-disallowed-deps`)
- lane (lane id)
- result (`pass` | `fail`)
- evaluated_at
- details (text — the failure artifact described in 4.5)

**`transitions[]`** — each entry:
- from (lane id)
- to (lane id)
- at
- blocked_by (list of guardrail names whose failure prevented an attempted transition, if any)

Metrics tables, if needed for performance, are materialized views over the artifact.

### Deferred from v1

- **Authentication and identity.** No agent or user identity in v1 — the API is open, anyone with access to the workspace can post implementations and trigger transitions. Real auth lands when Orc moves past prototype.
- **Users, membership, roles.** Project has no member list yet; the control tower is single-workspace. Ownership and human assignment are deferred (see 4.3).
- **Context versioning and reproducibility.** Project context, skills, and lane fields are edited in place; v1 does not version the source of truth and does not snapshot the composed context per check. The "context locked per agent run" rule (see 3) gives the loose guarantee that *during* a run nothing changes underneath the agent — but a historical check entry cannot be reproduced after later edits. If we want full reproducibility later, the likely path is to version Project, Skill, and Lane records and store a hash of the composed inputs on each check entry rather than the full text.
- **Override entities.** Out of scope (see 4.3).

---

## 9. Example flow

Task: *"Add RBAC to admin dashboard."*

1. Created in **Backlog**.
2. A human drags it into **Implementation**. Orc hands the operating agent the composed context: project (internal admin dashboard, current auth model, codebase pointers), Implementation lane (skills for writing safe RBAC code, allowed tools, must produce diff + summary + test artifact to exit), task description.
3. Agent appends an implementation attempt to the task artifact; task moves to **Review**.
4. Review checks run. Three fail (vulnerable dep, missing auth-path test, deployment-impact section empty). Each appends a check entry to the artifact; task status flips to **blocked** while it sits in Review.
5. Agent reads the artifact, addresses each failed check, appends a new implementation attempt, retries.
6. Review passes. Task moves to **Done**. Cycle metrics recorded.

---

## 10. Non-functional requirements

- **Low-friction adoption** — minimal process change at install.
- **Transparent** — users always see what is being checked and against what context.
- **Auditable** — every transition and evaluation is logged.
- **Secure by design** — Orc itself follows strong practices.
- **Reliable** — task state, transitions, and evaluations are durable.

---

## 11. What this spec deliberately omits

Earlier drafts spent significant space on CLI command syntax, agent integration patterns, future directions (interpretability, red-teaming, agent-to-agent security), positioning statements, and detailed onboarding flows. These are real concerns but not the load-bearing parts of v1. They should be designed once the composable-context model is stable, not before.

The mechanism to get right first is: **project context + lane context + task context, composed, queryable, and acted on by guardrails and agents at every handoff.** Everything else iterates around that.
