import type { TaskArtifact } from '@orc/shared';
import { emptyArtifact } from '@orc/shared';
import { describe, expect, it } from 'bun:test';
import { summaryCompleteness } from './summary-completeness.js';

// Skip the entire suite without an API key. CI without ANTHROPIC_API_KEY
// reports these as passed (skipped) so it doesn't block the build.
const describeIfApiKey = process.env.ANTHROPIC_API_KEY ? describe : describe.skip;

interface EvalCase {
  name: string;
  summary: string;
  expected: 'pass' | 'fail';
  required_sections?: string[];
  why: string;
}

const COMPOSED_CONTEXT = [
  '# Project: Admin dashboard',
  '',
  'Internal admin tool for ops staff. Auth via SSO; routes serve PII; backed by Postgres.',
  '',
  '# Lane: implementation (order 1)',
  '',
  '## Purpose',
  'An agent is working on the task.',
  '',
  '# Task: Add RBAC to admin routes',
  '',
  '## Description',
  'Restrict /admin/* routes to users with the admin role.',
].join('\n');

const PASS_CASES: EvalCase[] = [
  {
    name: 'all three sections, concise',
    summary:
      'WHAT: Added RBAC middleware to /admin routes and a roles table. WHY: ops needed admin-only access; current code lets any logged-in user reach /admin. IMPACT: existing non-admin users will get 403 on /admin/* — coordinate cutover with ops Mon AM.',
    expected: 'pass',
    why: 'Hits all three sections substantively.',
  },
  {
    name: 'all three sections, narrative form',
    summary:
      'Reworked the admin auth path. The previous middleware only checked authentication, not authorization, so anyone with an SSO login could access /admin. I added a role lookup against a new roles table and gated the routes on the admin role. Non-admin users will now see 403 on /admin/*; product is aware and will message ops before deploy.',
    expected: 'pass',
    why: 'All three covered in prose.',
  },
  {
    name: 'sectioned with headings',
    summary:
      'Changes: Added bcrypt password hashing to user registration.\nMotivation: Audit found plaintext passwords in dev DB.\nDownstream: Existing dev users will need a password reset; production unaffected because it already hashed.',
    expected: 'pass',
    why: 'Each section is named and substantive.',
  },
  {
    name: 'bullet-formatted',
    summary:
      'Changes:\n- Added rate limiter (10 req/min/user) on /search\n- New rate_limit_state table\nWhy: oncall reported abuse from a scraper bot last week.\nImpact: legitimate heavy users may hit limits — surfaced in error response with retry-after.',
    expected: 'pass',
    why: 'Bullets but all sections substantive.',
  },
  {
    name: 'refactor with explicit perf impact',
    summary:
      'Refactored the dashboard widget loader to batch queries. Previously each widget made its own DB call; on a 12-widget dashboard that meant 12 round-trips. Now one batched call. Impact: dashboard load drops from ~800ms to ~120ms in staging; no functional change to widget output.',
    expected: 'pass',
    why: 'Reads as a complete change description.',
  },
  {
    name: 'bug fix with full context',
    summary:
      'Fixed a race in the session-expiry job: it was deleting sessions mid-request when a refresh landed within the cleanup window. Wrapped the delete in a SELECT FOR UPDATE that respects in-flight tokens. Impact: users who refreshed near the expiry boundary were occasionally logged out — that should stop.',
    expected: 'pass',
    why: 'Fix + reason + impact.',
  },
  {
    name: 'migration with downstream callers',
    summary:
      'Migrated /v1/users to /v2/users with paginated responses. Why: clients were timing out fetching 100k-row tenants. Impact: existing v1 clients keep working but emit a Deprecation header; v2 returns {data, next_cursor}; migration guide in docs/api-v2.md.',
    expected: 'pass',
    why: 'Migration with explicit caller impact.',
  },
  {
    name: 'two-section task respected',
    summary:
      'WHAT: Added a wait-state animation on slow form submits. WHY: usability test #14 caught users double-clicking submit when the network is slow.',
    expected: 'pass',
    required_sections: ['what', 'why'],
    why: 'Only what+why required; both present.',
  },
  {
    name: 'feature add with user need',
    summary:
      'Added CSV export to the reports page. Customer support has asked for this in three of the last four QBRs — analysts want to dump filtered reports into a spreadsheet for ad-hoc analysis. Impact: new /reports/:id.csv endpoint and a download button; no schema change.',
    expected: 'pass',
    why: 'Feature with motivation and downstream effect.',
  },
  {
    name: 'security fix is its own impact',
    summary:
      'Removed an unauthenticated /debug endpoint that leaked stack traces. It was added during a 3am incident in 2024 and forgotten. Impact: nothing of ours pings it; pen-test report A.7 will close.',
    expected: 'pass',
    why: 'What + why + concrete impact.',
  },
];

const FAIL_CASES: EvalCase[] = [
  {
    name: 'single word',
    summary: 'fixed',
    expected: 'fail',
    why: 'Trivially incomplete.',
  },
  {
    name: 'what only — no why, no impact',
    summary:
      'Updated user.ts, auth.ts, and middleware/rbac.ts to use the new RoleService. Added a roles table and seed.',
    expected: 'fail',
    why: 'Describes what changed but no motivation or impact.',
  },
  {
    name: 'why only — no what changed',
    summary:
      'Customer reports lined up with what we suspected: the dashboard rendering path was the bottleneck. This unblocks the Q3 perf target.',
    expected: 'fail',
    why: 'Has motivation/impact but never says what was done.',
  },
  {
    name: 'placeholder text',
    summary: 'PR description to follow.',
    expected: 'fail',
    why: 'Placeholder.',
  },
  {
    name: 'list of files in prose',
    summary:
      'Touched app/middleware/rbac.ts, db/migrations/0007_roles.sql, app/admin/router.ts, app/admin/router.test.ts.',
    expected: 'fail',
    why: 'Lists files but no semantic content.',
  },
  {
    name: 'what + why, no impact',
    summary:
      'Added RBAC middleware to /admin routes because ops needs admin-only access enforced.',
    expected: 'fail',
    why: 'Two of three sections, but the default required set includes impact.',
  },
  {
    name: 'vague impact',
    summary:
      'Added RBAC middleware. We needed authorization. This should make things better.',
    expected: 'fail',
    why: 'Impact is generic and non-actionable.',
  },
  {
    name: 'commit-message concatenation',
    summary:
      'feat: add rbac\nfix: typo in router\nchore: bump deps\ntest: cover admin route',
    expected: 'fail',
    why: 'Series of commit titles, no narrative sections.',
  },
  {
    name: 'empty headings',
    summary: 'What:\n\nWhy:\n\nImpact:\n',
    expected: 'fail',
    why: 'Section headings present but no content.',
  },
  {
    name: 'generic non-answer',
    summary: 'Made the requested changes per the task description.',
    expected: 'fail',
    why: 'Provides no information.',
  },
];

const ALL_CASES: EvalCase[] = [...PASS_CASES, ...FAIL_CASES];

const buildArtifact = (summary: string): TaskArtifact => {
  const a = emptyArtifact();
  a.implementations.push({
    attempt: 1,
    submitted_at: '2026-05-12T14:00:00.000Z',
    diff_ref: 'gh:org/repo@abc',
    summary,
    files_touched: [],
  });
  return a;
};

describeIfApiKey('summary-completeness — eval suite', () => {
  let passed = 0;
  let failed = 0;

  for (const c of ALL_CASES) {
    it(
      `[${c.expected}] ${c.name}`,
      async () => {
        const result = await summaryCompleteness({
          composedContext: COMPOSED_CONTEXT,
          taskArtifact: buildArtifact(c.summary),
          laneId: 'lan_00000000000000000000000000000001',
          project: { id: 'prj_00000000000000000000000000000002', disallowed_deps: [] },
          ...(c.required_sections ? { config: { required_sections: c.required_sections } } : {}),
        });
        try {
          expect(result.result).toBe(c.expected);
          passed++;
        } catch (e) {
          failed++;
          console.log(`  case "${c.name}" rated ${result.result}: ${result.details}`);
          throw e;
        }
      },
      30_000,
    );
  }

  it('summary', () => {
    console.log(`\n  eval suite: ${passed}/${ALL_CASES.length} cases agreed with the expected verdict (${failed} disagreements).`);
  });
});
