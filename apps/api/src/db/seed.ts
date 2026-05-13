import 'dotenv/config';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { closeDb, getDb } from './client.js';
import { createProject, listLanesForProject, updateLane } from '../domain/projects.js';
import { createSkill } from '../domain/skills.js';
import { createTask } from '../domain/tasks.js';

/**
 * Wipe and reseed with a known demo state. Every task starts in
 * Backlog and the workspace at apps/api/sandbox/helloworld/ starts
 * empty (apart from a README explaining where you are). The whole
 * lifecycle — claim → implement → submit → checks → advance — is the
 * thing you actually drive yourself, which is what makes this a real
 * end-to-end exercise rather than a pre-baked tour.
 *
 * Run with: pnpm --filter @orc/api db:seed
 */

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// apps/api/sandbox/helloworld. The api process's CWD is apps/api/, so
// external-command below uses `cwd: 'sandbox/helloworld'`.
const WORKSPACE = resolve(__dirname, '../../sandbox/helloworld');

const PROJECT_CONTEXT = `
Tiny Node.js project used to drive Orc end-to-end. The workspace lives at
\`apps/api/sandbox/helloworld/\` (relative to this repo). Completing a task
on this project means writing real files into that directory; the
Implementation lane's exit check shells out against the workspace before
letting a task move to Review.

Conventions:
- Implementation summaries should hit WHAT / WHY / IMPACT.
- The Implementation lane runs \`node hello.js | grep -q "Hello, world!"\`
  on exit, so the workspace must contain a working hello.js before any
  task can leave Implementation. The first task here is to write it.
`.trim();

const README_CONTENT = `# Hello World workspace

Runtime sandbox for the seeded **Hello World** project. As you work tasks
in the control tower, files land here.

Lane checks shell out against this directory. The Implementation lane
runs \`node hello.js | grep -q "Hello, world!"\` before letting a task
move to Review, so this directory must end up containing a working
\`hello.js\` before *any* task can advance past Implementation. That is
also the seeded first task.

Reset any time with: \`pnpm --filter @orc/api db:seed\`.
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

  console.log(`(re)creating empty workspace at ${WORKSPACE}`);
  rmSync(WORKSPACE, { recursive: true, force: true });
  mkdirSync(WORKSPACE, { recursive: true });
  writeFileSync(`${WORKSPACE}/README.md`, README_CONTENT);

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

  console.log('seeding tasks (all in Backlog)...');
  await createTask({
    project_id: project.id,
    title: 'Write hello.js — prints "Hello, world!"',
    description:
      'Create `apps/api/sandbox/helloworld/hello.js` so that `node hello.js` prints exactly `Hello, world!` on stdout. This is the prerequisite for every other task: the Implementation lane will not let anything leave until this file exists and works.',
  });
  await createTask({
    project_id: project.id,
    title: 'Add greet.js — a `greet(name)` module used by hello.js',
    description:
      'Create `apps/api/sandbox/helloworld/greet.js` exporting `greet(name)` that returns `Hello, ${name}!`. Update hello.js to import greet and call `greet("world")` so the lane check still passes.',
  });
  await createTask({
    project_id: project.id,
    title: 'Add hello.test.js — assert greet("world") returns "Hello, world!"',
    description:
      'Use `node:assert`. The test should run with `node hello.test.js` and exit 0 on success. Depends on greet.js existing.',
  });

  await closeDb();

  console.log('');
  console.log(`seeded — project: ${project.id} (Hello World)`);
  console.log(`workspace: ${WORKSPACE} (empty apart from README)`);
  console.log('open http://localhost:3000 — claim a task and drive it through.');
};

main().catch((err) => {
  console.error('seed failed:', err);
  process.exit(1);
});
