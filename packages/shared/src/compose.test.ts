import { describe, expect, it } from 'bun:test';
import {
  composeContext,
  emptyArtifact,
  type Lane,
  type Project,
  type Skill,
  type Task,
} from './index.js';

const PROJECT: Project = {
  id: 'prj_00000000000000000000000000000001',
  name: 'Admin dashboard',
  context: 'Internal admin tool for ops staff. Auth via SSO. Hosted on Fly.',
  disallowed_deps: [],
  created_at: '2026-05-12T10:00:00.000Z',
  updated_at: '2026-05-12T10:00:00.000Z',
};

const LANE: Lane = {
  id: 'lan_00000000000000000000000000000002',
  project_id: PROJECT.id,
  name: 'review',
  order: 2,
  purpose: 'Implementation is submitted; lane guardrails evaluate it.',
  entry_criteria: [],
  exit_criteria: ['summary-present', { guardrail: 'external-command', config: { command: 'npm test' } }],
  skill_refs: ['skl_00000000000000000000000000000003'],
  tools: ['bash', 'read_file'],
};

const SKILL: Skill = {
  id: 'skl_00000000000000000000000000000003',
  name: 'how-to-review',
  content: 'Be precise. Cite line numbers when flagging issues.',
  created_at: '2026-05-12T10:00:00.000Z',
  updated_at: '2026-05-12T10:00:00.000Z',
};

const TASK: Task = {
  id: 'tsk_00000000000000000000000000000004',
  project_id: PROJECT.id,
  current_lane_id: LANE.id,
  status: 'active',
  title: 'Add RBAC to admin dashboard',
  description: 'Restrict admin routes to admin role.',
  artifact: {
    ...emptyArtifact(),
    implementations: [
      {
        attempt: 1,
        submitted_at: '2026-05-12T14:02:00.000Z',
        diff_ref: 'gh:org/repo@a1b2c3d',
        summary: 'Added RBAC middleware and role table.',
        files_touched: ['app/middleware/rbac.ts', 'db/migrations/0007_role.sql'],
      },
    ],
    checks: [
      {
        guardrail: 'summary-present',
        lane: LANE.id,
        result: 'pass',
        evaluated_at: '2026-05-12T14:03:00.000Z',
        details: 'Summary is non-empty.',
      },
    ],
    transitions: [{ from: LANE.id, to: LANE.id, at: '2026-05-12T14:02:00.000Z' }],
  },
  created_at: '2026-05-12T13:50:00.000Z',
  updated_at: '2026-05-12T14:02:00.000Z',
};

describe('composeContext', () => {
  it('is deterministic for identical inputs', () => {
    const a = composeContext({ project: PROJECT, lane: LANE, skills: [SKILL], task: TASK });
    const b = composeContext({ project: PROJECT, lane: LANE, skills: [SKILL], task: TASK });
    expect(a.text).toBe(b.text);
    expect(a.composition_version).toBe(b.composition_version);
    expect(a.approx_token_count).toBe(b.approx_token_count);
  });

  it('changes when any input changes', () => {
    const baseline = composeContext({
      project: PROJECT,
      lane: LANE,
      skills: [SKILL],
      task: TASK,
    }).text;

    const projChanged = composeContext({
      project: { ...PROJECT, context: 'something different' },
      lane: LANE,
      skills: [SKILL],
      task: TASK,
    }).text;
    expect(projChanged).not.toBe(baseline);

    const laneChanged = composeContext({
      project: PROJECT,
      lane: { ...LANE, exit_criteria: [] },
      skills: [SKILL],
      task: TASK,
    }).text;
    expect(laneChanged).not.toBe(baseline);

    const taskChanged = composeContext({
      project: PROJECT,
      lane: LANE,
      skills: [SKILL],
      task: { ...TASK, status: 'blocked' },
    }).text;
    expect(taskChanged).not.toBe(baseline);
  });

  it('renders criteria config with sorted keys for stability', () => {
    const a = composeContext({
      project: PROJECT,
      lane: {
        ...LANE,
        exit_criteria: [{ guardrail: 'x', config: { b: 2, a: 1 } }],
      },
      skills: [],
      task: TASK,
    }).text;
    const b = composeContext({
      project: PROJECT,
      lane: {
        ...LANE,
        exit_criteria: [{ guardrail: 'x', config: { a: 1, b: 2 } }],
      },
      skills: [],
      task: TASK,
    }).text;
    expect(a).toBe(b);
  });

  it('produces a stable snapshot of the full composed output', () => {
    const { text } = composeContext({ project: PROJECT, lane: LANE, skills: [SKILL], task: TASK });
    expect(text).toMatchInlineSnapshot(`
      "# Project: Admin dashboard

      Internal admin tool for ops staff. Auth via SSO. Hosted on Fly.

      # Lane: review (order 2)

      ## Purpose
      Implementation is submitted; lane guardrails evaluate it.

      ## Entry criteria
      _(none)_

      ## Exit criteria
      - summary-present
      - external-command {"command":"npm test"}

      ## Allowed tools
      - bash
      - read_file

      ## Skills

      ### how-to-review
      Be precise. Cite line numbers when flagging issues.

      # Task: Add RBAC to admin dashboard

      Status: \`active\`

      ## Description
      Restrict admin routes to admin role.

      ## Implementations (1)

      ### Attempt 1 — submitted 2026-05-12T14:02:00.000Z
      diff: gh:org/repo@a1b2c3d
      summary: Added RBAC middleware and role table.
      files:
        - app/middleware/rbac.ts
        - db/migrations/0007_role.sql

      ## Checks (1)

      ### summary-present on lane lan_00000000000000000000000000000002 — pass at 2026-05-12T14:03:00.000Z
      Summary is non-empty.

      ## Transitions
      - lan_00000000000000000000000000000002 → lan_00000000000000000000000000000002 at 2026-05-12T14:02:00.000Z
      "
    `);
  });
});
