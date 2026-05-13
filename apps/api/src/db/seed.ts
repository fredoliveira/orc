import 'dotenv/config';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { closeDb, getDb } from './client.js';
import { createProject, listLanesForProject, updateLane } from '../domain/projects.js';
import { createSkill } from '../domain/skills.js';
import {
  createTask,
  requestTransition,
  submitImplementation,
} from '../domain/tasks.js';

/**
 * Wipe and reseed with a known demo state where tasks correspond to
 * real files in a real workspace. Lane checks (specifically the
 * `external-command` on Implementation exit) actually run against that
 * workspace, so an agent — or you — has somewhere tangible to act and
 * something tangible to verify.
 *
 * The Implementation lane is configured to require:
 *   - summary-present       (always)
 *   - external-command      (runs `node hello.js | grep -q "Hello, world!"`)
 *
 * The seed pre-populates hello.js (so the "Write hello.js" task can
 * legitimately be walked to Done) and intentionally leaves the second
 * task blocked on an empty summary so the retry loop is exercisable
 * the moment you open the board.
 *
 * Run with: pnpm --filter @orc/api db:seed
 */

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// apps/api/sandbox/helloworld — relative to the api package's CWD as
// `sandbox/helloworld`, which is what external-command uses below.
const WORKSPACE = resolve(__dirname, '../../sandbox/helloworld');

const PROJECT_CONTEXT = `
Tiny Node.js project used to demo Orc end-to-end. The workspace lives at
\`apps/api/sandbox/helloworld/\` (relative to this repo). Anyone — human or
agent — completing a task on this project writes real files into that
directory; lane checks execute shell commands against it.

What you'll find:
- \`hello.js\`     — entry point; should print "Hello, world!" when run
- \`README.md\`    — short orientation
- Anything else you add as tasks progress.

Conventions for tasks here:
- Implementation summaries should hit WHAT / WHY / IMPACT — the
  Implementation lane's exit check looks for a non-empty summary.
- The Implementation lane also runs \`node hello.js | grep -q "Hello,
  world!"\` against the workspace before letting a task leave. If your
  change accidentally breaks the hello-world output, the transition
  will block.
`.trim();

const README_CONTENT = `# Hello World workspace

This directory is the runtime sandbox for the seeded **Hello World** demo
project. Files here are written by humans or agents working on tasks in
the control tower; Orc's \`external-command\` check shells out against
this directory to verify that the workspace is in a good state.

The seed wrote:
- \`hello.js\` (the result of the seeded "Write hello.js" task, which is
  marked Done)
- this \`README.md\`

Try the demo:
1. Open http://localhost:3000
2. Click the **Add greet.js** task (it's blocked in Implementation)
3. Open the **Submit attempt** tab; write a real summary; click
   **Submit and try → review**
4. summary-present passes; external-command runs \`node hello.js |
   grep -q "Hello, world!"\` against this directory; both pass; the
   task advances

Break \`hello.js\` (change the string) and watch the next transition
attempt block on the external-command check. The seed is reproducible —
re-run \`pnpm --filter @orc/api db:seed\` any time.
`;

const HELLO_JS_CONTENT = `console.log('Hello, world!');
`;

const SUMMARY_SKILL = `
# Writing good implementation summaries

Every implementation attempt's summary should cover three things so the next
reader can act on it without re-reading the diff:

- **WHAT** — what changed at the file/function level
- **WHY** — the motivation; reference the task description or constraint
- **IMPACT** — downstream effect; what to watch for after merge

Avoid placeholder text ("TBD"), file-list-only summaries, and generic
phrasings ("made the requested changes").
`.trim();

const WORKSPACE_SKILL = `
# Working in this workspace

The workspace lives at \`apps/api/sandbox/helloworld/\` relative to the repo
root. You can read, create, and modify any file in it. The Implementation
lane checks that:
- \`hello.js\` exists and prints \`Hello, world!\` when invoked with \`node\`

If you change \`hello.js\`, keep that contract — or expect transitions out
of Implementation to block until you restore it.
`.trim();

const main = async () => {
  const db = getDb();

  console.log('clearing database...');
  await db.execute(sql`TRUNCATE projects, skills RESTART IDENTITY CASCADE`);

  console.log(`(re)creating workspace at ${WORKSPACE}`);
  rmSync(WORKSPACE, { recursive: true, force: true });
  mkdirSync(WORKSPACE, { recursive: true });
  writeFileSync(`${WORKSPACE}/README.md`, README_CONTENT);
  writeFileSync(`${WORKSPACE}/hello.js`, HELLO_JS_CONTENT);

  console.log('creating project + skills...');
  const { project } = await createProject({
    name: 'Hello World',
    context: PROJECT_CONTEXT,
    disallowed_deps: [],
  });

  const summarySkill = await createSkill({
    name: 'good-summaries',
    content: SUMMARY_SKILL,
  });
  const workspaceSkill = await createSkill({
    name: 'this-workspace',
    content: WORKSPACE_SKILL,
  });

  console.log('configuring lanes...');
  const lanes = await listLanesForProject(project.id);
  const byOrder = Object.fromEntries(lanes.map((l) => [l.order, l] as const));
  const implementation = byOrder[1]!;
  const review = byOrder[2]!;

  await updateLane(implementation.id, {
    skill_refs: [workspaceSkill.id, summarySkill.id],
    tools: ['bash', 'read_file', 'write_file'],
    exit_criteria: [
      'summary-present',
      {
        guardrail: 'external-command',
        config: {
          command: "node hello.js | grep -q 'Hello, world!'",
          cwd: 'sandbox/helloworld',
        },
      },
    ],
  });
  await updateLane(review.id, {
    skill_refs: [summarySkill.id],
    tools: ['bash', 'read_file'],
  });

  console.log('seeding tasks...');

  // 1) DONE — "Write hello.js". The workspace already has the file; we
  //    walk this task through the full lifecycle, and both checks pass
  //    against the real workspace as it does.
  const writeHello = await createTask({
    project_id: project.id,
    title: 'Write hello.js — prints "Hello, world!"',
    description:
      'Create `apps/api/sandbox/helloworld/hello.js` so that `node hello.js` prints exactly `Hello, world!` on stdout.',
  });
  await requestTransition(writeHello.id, implementation.id);
  await submitImplementation(writeHello.id, {
    diff_ref: 'seed:hello-js-v1',
    summary:
      'WHAT: created hello.js with a single `console.log("Hello, world!")`. WHY: every other task in this project builds on a working hello-world entry point. IMPACT: `node hello.js` now prints the expected line; lane external-command check has a baseline to verify against.',
    files_touched: ['hello.js'],
  });
  await requestTransition(writeHello.id, review.id);
  await requestTransition(writeHello.id, byOrder[3]!.id);

  // 2) IMPLEMENTATION, BLOCKED — "Add greet.js". Task was claimed and
  //    an attempt submitted with an empty summary; the transition out
  //    of Implementation blocked on summary-present. external-command
  //    would still pass (hello.js is untouched), so the blocker is
  //    only the missing summary — exactly the retry case the drawer's
  //    Submit attempt tab is designed to resolve.
  const greet = await createTask({
    project_id: project.id,
    title: 'Add greet.js — a `greet(name)` module used by hello.js',
    description:
      'Create `apps/api/sandbox/helloworld/greet.js` exporting `greet(name)` that returns `Hello, ${name}!`. Update hello.js to import greet and call `greet("world")` so the output is unchanged.',
  });
  await requestTransition(greet.id, implementation.id);
  await submitImplementation(greet.id, {
    diff_ref: 'seed:greet-attempt-1',
    summary: '   ',
    files_touched: ['greet.js', 'hello.js'],
  });
  await requestTransition(greet.id, review.id);

  // 3) BACKLOG — fresh follow-up task, ready to claim
  await createTask({
    project_id: project.id,
    title: 'Add hello.test.js — assert greet("world") returns "Hello, world!"',
    description:
      'Use `node:assert`. The test should run with `node hello.test.js` and exit 0 on success. Depends on greet.js existing.',
  });

  await closeDb();

  console.log('');
  console.log(`seeded — project: ${project.id} (Hello World)`);
  console.log(`workspace: ${WORKSPACE}`);
  console.log('open http://localhost:3000 — the "Add greet.js" task is blocked and ready to retry.');
};

main().catch((err) => {
  console.error('seed failed:', err);
  process.exit(1);
});
