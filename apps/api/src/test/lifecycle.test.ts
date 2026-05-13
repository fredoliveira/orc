import { ARTIFACT_VERSION } from '@orc/shared';
import { afterAll, describe, expect, it } from 'bun:test';
import { buildApp } from '../app.js';
import { closeDb } from '../db/client.js';

const app = buildApp();

const post = async (path: string, body: unknown) =>
  app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

const get = async (path: string) => app.request(path);

const createProjectWithLanes = async (label: string) => {
  const res = await post('/projects', { name: `${label} ${Date.now()}`, context: label });
  if (res.status !== 201) throw new Error(`create project failed: ${await res.text()}`);
  const body = (await res.json()) as {
    project: { id: string };
    lanes: { id: string; name: string; order: number }[];
  };
  const byOrder = (order: number): string => {
    const lane = body.lanes.find((l) => l.order === order);
    if (!lane) throw new Error(`no lane with order ${order}`);
    return lane.id;
  };
  return { projectId: body.project.id, byOrder };
};

const createTask = async (projectId: string, title = 'Add RBAC') => {
  const res = await post('/tasks', { project_id: projectId, title, description: 't' });
  if (res.status !== 201) throw new Error(`create task failed: ${await res.text()}`);
  return (await res.json()) as { id: string; current_lane_id: string };
};

afterAll(async () => {
  await closeDb();
});

describe('task lifecycle via API', () => {
  it('walks Backlog → Done when each lane criterion is satisfied', async () => {
    const { projectId, byOrder } = await createProjectWithLanes('walk');
    const task = await createTask(projectId);

    let r = await post(`/tasks/${task.id}/transition`, { to_lane_id: byOrder(1) });
    expect(r.status).toBe(200);

    // skip-a-lane stays rejected by the state machine (M1 invariant)
    r = await post(`/tasks/${task.id}/transition`, { to_lane_id: byOrder(3) });
    expect(r.status).toBe(422);
    expect(await r.json()).toMatchObject({
      error: 'transition-rejected',
      details: { reason: 'target-not-adjacent' },
    });

    // Implementation lane carries `summary-present` on its exit, so we
    // need a submission with a non-empty summary before we can leave.
    r = await post(`/tasks/${task.id}/implementations`, {
      diff_ref: 'gh:org/repo@a1b2c3d',
      summary: 'Added RBAC middleware and role table.',
    });
    expect(r.status).toBe(201);

    r = await post(`/tasks/${task.id}/transition`, { to_lane_id: byOrder(2) });
    expect(r.status).toBe(200);
    let body = (await r.json()) as { blocked: boolean; ran_checks: { result: string }[] };
    expect(body.blocked).toBe(false);
    expect(body.ran_checks.every((c) => c.result === 'pass')).toBe(true);

    r = await post(`/tasks/${task.id}/transition`, { to_lane_id: byOrder(3) });
    expect(r.status).toBe(200);

    const finalRes = await get(`/tasks/${task.id}`);
    const final = (await finalRes.json()) as {
      task: {
        status: string;
        current_lane_id: string;
        artifact: { artifact_version: number; transitions: { from: string; to: string }[] };
      };
      composed_context: { text: string; approx_token_count: number; composition_version: number };
    };
    expect(final.task.status).toBe('active');
    expect(final.task.current_lane_id).toBe(byOrder(3));
    expect(final.task.artifact.transitions).toHaveLength(3);
    expect(final.task.artifact.artifact_version).toBe(ARTIFACT_VERSION);
    expect(final.composed_context.composition_version).toBe(1);
  });

  it('blocks the transition on a failed check, then advances after retry', async () => {
    const { projectId, byOrder } = await createProjectWithLanes('retry-loop');
    const task = await createTask(projectId);

    // Move to implementation, submit an attempt with an empty summary
    let r = await post(`/tasks/${task.id}/transition`, { to_lane_id: byOrder(1) });
    expect(r.status).toBe(200);

    r = await post(`/tasks/${task.id}/implementations`, {
      diff_ref: 'gh:org/repo@empty',
      summary: '   ',
    });
    expect(r.status).toBe(201);

    // Implementation → Review evaluates `summary-present`, which fails.
    r = await post(`/tasks/${task.id}/transition`, { to_lane_id: byOrder(2) });
    expect(r.status).toBe(200);
    let body = (await r.json()) as {
      blocked: boolean;
      ran_checks: { guardrail: string; result: string; details: string }[];
      task: { status: string; current_lane_id: string };
    };
    expect(body.blocked).toBe(true);
    expect(body.task.status).toBe('blocked');
    expect(body.task.current_lane_id).toBe(byOrder(1)); // stayed in source
    const failed = body.ran_checks.find((c) => c.result === 'fail');
    expect(failed?.guardrail).toBe('summary-present');
    expect(failed?.details).toMatch(/empty summary/i);

    // Retry: submit a real attempt, then transition again.
    r = await post(`/tasks/${task.id}/implementations`, {
      diff_ref: 'gh:org/repo@real',
      summary: 'Real summary describing the change.',
    });
    expect(r.status).toBe(201);
    const afterSubmit = (await r.json()) as { status: string };
    expect(afterSubmit.status).toBe('active'); // submission unblocks

    r = await post(`/tasks/${task.id}/transition`, { to_lane_id: byOrder(2) });
    expect(r.status).toBe(200);
    body = (await r.json()) as typeof body;
    expect(body.blocked).toBe(false);
    expect(body.task.current_lane_id).toBe(byOrder(2));

    // Final shape: two transition entries (one failed, one successful)
    // and two check entries (one fail, one pass) for summary-present.
    const finalRes = await get(`/tasks/${task.id}`);
    const final = (await finalRes.json()) as {
      task: {
        artifact: {
          implementations: { attempt: number }[];
          checks: { guardrail: string; result: string }[];
          transitions: { from: string; to: string; blocked_by?: string[] }[];
        };
      };
    };
    expect(final.task.artifact.implementations.map((i) => i.attempt)).toEqual([1, 2]);
    expect(final.task.artifact.checks).toHaveLength(2);
    expect(final.task.artifact.transitions).toHaveLength(3); // backlog→impl, impl→review (blocked), impl→review (pass)
    expect(final.task.artifact.transitions[1]?.blocked_by).toEqual(['summary-present']);
    expect(final.task.artifact.transitions[2]?.blocked_by).toBeUndefined();
  });

  it('rejects moves on a missing task with 404', async () => {
    const r = await post('/tasks/tsk_00000000000000000000000000000000/transition', {
      to_lane_id: 'lan_00000000000000000000000000000001',
    });
    expect(r.status).toBe(404);
  });

  it('rejects bad ids at the API edge with 400', async () => {
    const r = await post('/tasks', { project_id: 'not-an-id', title: 'x' });
    expect(r.status).toBe(400);
  });
});
