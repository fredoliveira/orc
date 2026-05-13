# Skill: Driving Orc through the CLI

Use the `orc` CLI to claim a task, do the work, submit your implementation, handle any failed checks, and advance the task through its lanes until it's Done.

This skill assumes a working `orc` binary on PATH (or `pnpm exec tsx apps/cli/src/main.ts` from the repo root) and an Orc API reachable at `$ORC_API_URL` (defaults to `http://localhost:3001`).

---

## What Orc is

Orc is a control plane for AI-native engineering. Each task lives in a lane (Backlog → Implementation → Review → Done by default) and inherits a *composed context* — the project's description plus the current lane's purpose, skills, tools, and entry/exit criteria. Transitions between lanes run **guardrails**; if any fails the task gets `status: blocked` and stays in its source lane until you fix the underlying issue and retry.

The CLI is the canonical agent surface. Every command maps 1:1 onto an API endpoint and the output is grep-friendly. Read the help text with `orc --help`.

---

## The loop

```
1.  orc tasks list --project <prj_...> --status active  # find work
2.  orc tasks transition <tsk_...> --to implementation  # claim it
3.  orc tasks get <tsk_...> > context.md                # read the frozen
                                                        # composed context
4.  # … do the actual implementation work …
5.  orc tasks submit <tsk_...> \
      --diff-ref "gh:org/repo@<sha>" \
      --summary "WHAT … WHY … IMPACT …" \
      --files-touched path/a path/b \
      --deps newpkg@1.0.0                               # only if you
                                                        # added deps
6.  orc tasks transition <tsk_...> --to review
        ↳ exit 0  → task advanced to Review, keep going
        ↳ exit 2  → BLOCKED. Read the printed checks; address each.
                    Then go back to step 5 with a new attempt.
7.  orc tasks transition <tsk_...> --to done
```

Step 3 is important: `orc tasks get` opens a **run snapshot** server-side. Subsequent reads under the same `run_id` return identical bytes even if a human edits the project context or lane criteria mid-run. The `run_id` is printed on stderr; the composed context goes to stdout so you can pipe it to a file, then read the file as you work.

---

## Interpreting failure

A blocked transition prints the failed checks inline:

```
$ orc tasks transition tsk_… --to review
transition BLOCKED
task: tsk_… now in implementation (status: blocked)

checks:
  - FAIL  summary-present
      Attempt 1 has an empty summary. Provide a summary that describes
      what changed and why before retrying.
```

Exit codes:
- `0` — transition succeeded
- `2` — transition was attempted but **blocked** by failing checks
- `1` — CLI-level error (network, malformed args, etc.)

A blocked task can be unblocked only by submitting a new implementation attempt and trying the transition again. The artifact (`orc tasks artifact <tsk_...>`) records every attempt, every check, and every transition — read it when you need more detail than the inline output offers.

---

## What the guardrails read

Different checks read different fields on your implementation submission. If a check fires "no evidence to evaluate", you forgot to populate the matching flag:

| Check | Reads | CLI flag |
|---|---|---|
| `summary-present` | latest `summary` | `--summary` |
| `summary-completeness` | latest `summary` + composed context | `--summary` |
| `no-secrets-in-diff` | latest `diff_content` | `--diff-content-file <path>` |
| `no-disallowed-deps` | latest `deps_added` + project's `disallowed_deps` | `--deps <list>` |
| `tests-pass` | latest `tests.passed` | `--tests-passed` / `--tests-failed` (+ optional `--tests-output-file`) |
| `external-command` | runs a shell command server-side | (configured on the lane) |

If a lane attaches a check, the corresponding flag is required on submission — checks fail closed when the evidence is missing.

---

## When to stop

If checks keep failing in the same way across multiple attempts, **stop and surface the problem**. Don't loop indefinitely. Likely causes:

- The lane is configured to require something the task can't reasonably produce (e.g. `tests-pass` on a docs-only task). Ask whether to detach the criterion.
- The agent's interpretation of WHAT/WHY/IMPACT differs from what `summary-completeness` is looking for. Read the check's `details` field carefully — it tells you exactly what's missing.
- The project's `disallowed_deps` list contains a dep you genuinely need. Coordinate the policy decision rather than smuggling the dep in under a different name.

---

## Useful one-liners

```sh
# Pretty-print the full artifact:
orc tasks artifact tsk_… --json | jq

# Just the latest check status:
orc tasks get tsk_… --json | jq '.task.artifact.checks[-1]'

# Submit a long summary from a file:
orc tasks submit tsk_… --diff-ref "gh:org/r@abc" --summary - < /tmp/summary.md

# Use a non-default API:
ORC_API_URL=https://orc.internal.example.com orc tasks list --project prj_…
```
