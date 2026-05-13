import 'dotenv/config';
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
 * Wipe and reseed with a known demo state. Runs against the local API
 * database (`DATABASE_URL`). Idempotent — repeated runs produce the
 * same shape (timestamps differ; IDs are random).
 *
 * The demo project covers every interesting lane state so the control
 * tower has something meaningful to render the moment a contributor
 * spins it up:
 *   Backlog          — one fresh task
 *   Implementation   — one in-flight, one blocked on summary-present
 *   Review           — one through-the-loop and waiting for review
 *   Done             — one shipped
 */

const PROJECT_CONTEXT = `
Internal admin tool for ops staff. Auth via SSO; routes serve PII; backed by Postgres.
All admin actions land in an audit log table that the security team reviews weekly.

When working on this project:
- prefer composable middleware over inline checks
- every endpoint that mutates state must update the audit log
- third-party dependencies are vetted; see disallowed_deps below before adding new ones
`.trim();

const SUMMARY_SKILL = `
# Writing a good implementation summary

Every implementation attempt's summary must address three sections so the next reader can act on it without re-reading the diff:

- **WHAT** — what changed at the file/component/behavior level. Be specific. ("Added RBAC middleware to /admin routes and a roles table.")
- **WHY** — the motivation. Reference the policy, incident, or constraint that demanded this change.
- **IMPACT** — downstream effect. Who is affected, what breaks, what to watch for after deploy.

Avoid placeholder text ("TBD"), file-list-only summaries, and generic phrasings ("made the requested changes"). A reader who only sees this summary should be able to decide whether to deploy.
`.trim();

const RBAC_SKILL = `
# Writing safe RBAC code

Authorization is a separate concern from authentication. Authentication tells you who someone is; authorization tells you what they can do.

For this project:
- attach the role lookup as middleware, not inside handlers
- fail closed: when a role lookup errors, treat the user as having no role
- log every denied request to the audit table with reason="rbac_denied"
- never check role strings directly in handlers — use the role constants in app/auth/roles.ts
`.trim();

const main = async () => {
  const db = getDb();

  console.log('clearing all data...');
  // CASCADE on projects clears lanes / tasks / runs; skills are separate.
  await db.execute(sql`TRUNCATE projects, skills RESTART IDENTITY CASCADE`);

  console.log('creating project + skills...');
  const { project } = await createProject({
    name: 'Admin Console',
    context: PROJECT_CONTEXT,
    disallowed_deps: ['libfoo@1.2.3', 'gpl-3.0'],
  });

  const summarySkill = await createSkill({
    name: 'how-to-write-good-summaries',
    content: SUMMARY_SKILL,
  });
  const rbacSkill = await createSkill({
    name: 'how-to-write-safe-RBAC',
    content: RBAC_SKILL,
  });

  console.log('configuring lanes...');
  const lanes = await listLanesForProject(project.id);
  const byOrder = Object.fromEntries(lanes.map((l) => [l.order, l] as const));
  const implementation = byOrder[1]!;
  const review = byOrder[2]!;

  await updateLane(implementation.id, {
    skill_refs: [rbacSkill.id, summarySkill.id],
    tools: ['bash', 'read_file', 'write_file', 'search'],
  });
  await updateLane(review.id, {
    skill_refs: [summarySkill.id],
    tools: ['bash', 'read_file'],
  });

  console.log('creating tasks...');

  // 1) Backlog — fresh, untouched
  await createTask({
    project_id: project.id,
    title: 'Add CSV export to the reports endpoint',
    description:
      'Customer support has asked for this in three QBRs. Endpoint should stream large reports without buffering.',
  });

  // 2) Implementation, in flight (one good attempt, status active)
  const inFlight = await createTask({
    project_id: project.id,
    title: 'Add audit log to /admin/users mutations',
    description:
      'All admin user changes must land in a separate audit log table. SOC2 audit row A.12.',
  });
  await requestTransition(inFlight.id, byOrder[1]!.id);
  await submitImplementation(inFlight.id, {
    diff_ref: 'gh:org/admin-console@a4f1b9c',
    summary:
      'WHAT: added admin_audit_log table; new before-mutate hook on /admin/users routes. WHY: SOC2 A.12 — PII changes must be traceable. IMPACT: callers unchanged; new retention worker runs nightly to enforce ≥ 1 year.',
    files_touched: [
      'app/middleware/audit.ts',
      'db/migrations/0011_admin_audit_log.sql',
      'app/admin/users.test.ts',
    ],
  });

  // 3) Implementation, blocked — empty summary attempt; transition recorded with blocked_by
  const blocked = await createTask({
    project_id: project.id,
    title: 'Rotate signing keys for session tokens',
    description: 'Quarterly rotation. Coordinate with sessions team before flipping.',
  });
  await requestTransition(blocked.id, byOrder[1]!.id);
  await submitImplementation(blocked.id, {
    diff_ref: 'gh:org/admin-console@halfway',
    summary: '   ',
  });
  await requestTransition(blocked.id, byOrder[2]!.id);

  // 4) Review — fully through implementation, awaiting human review
  const inReview = await createTask({
    project_id: project.id,
    title: 'Adopt CSRF middleware on POST handlers',
    description:
      'Pen-test report A.7 flagged CSRF tokens missing on /admin POST routes. Wire the middleware once at the router level.',
  });
  await requestTransition(inReview.id, byOrder[1]!.id);
  await submitImplementation(inReview.id, {
    diff_ref: 'gh:org/admin-console@b220e7a',
    summary:
      'WHAT: registered the csrf middleware at the admin router root; added token-issuing endpoint at /admin/csrf-token; updated all admin form templates to include the token. WHY: pen-test A.7. IMPACT: forms must include the token; non-form clients should fetch from /admin/csrf-token.',
    files_touched: [
      'app/admin/router.ts',
      'app/admin/csrf-token.ts',
      'app/views/admin/_form.ejs',
    ],
  });
  await requestTransition(inReview.id, byOrder[2]!.id);

  // 5) Done — completed task, illustrating cycle complete
  const shipped = await createTask({
    project_id: project.id,
    title: 'Migrate /v1/users to paginated /v2/users',
    description:
      'v1 returns the full user list; on tenants with >100k users this times out. v2 cursor-paginates.',
  });
  await requestTransition(shipped.id, byOrder[1]!.id);
  await submitImplementation(shipped.id, {
    diff_ref: 'gh:org/admin-console@v2-users',
    summary:
      'WHAT: added /v2/users with cursor pagination ({data, next_cursor}). v1 keeps working but emits a Deprecation header. WHY: v1 timed out on large tenants. IMPACT: existing v1 clients are unaffected; new clients should use v2.',
    files_touched: [
      'app/api/v2/users.ts',
      'app/api/v1/users.ts',
      'docs/api/v2-migration.md',
    ],
  });
  await requestTransition(shipped.id, byOrder[2]!.id);
  await requestTransition(shipped.id, byOrder[3]!.id);

  await closeDb();

  console.log('');
  console.log(`seeded — project: ${project.id} (${project.name})`);
  console.log('open http://localhost:3000 to explore.');
};

main().catch((err) => {
  console.error('seed failed:', err);
  process.exit(1);
});
