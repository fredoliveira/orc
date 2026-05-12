import { ARTIFACT_VERSION } from '@orc/shared';
import { afterAll, describe, expect, it } from 'vitest';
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

afterAll(async () => {
  await closeDb();
});

describe('task lifecycle (Backlog → Done) via API', () => {
  it('walks the default lanes, rejects illegal moves, accumulates transitions', async () => {
    const create = await post('/projects', {
      name: `Integration project ${Date.now()}`,
      context: 'integration test',
    });
    expect(create.status).toBe(201);
    const { project, lanes } = (await create.json()) as {
      project: { id: string };
      lanes: { id: string; name: string; order: number }[];
    };

    const byOrder = Object.fromEntries(lanes.map((l) => [l.order, l.id]));
    expect(lanes.map((l) => l.name)).toEqual(['backlog', 'implementation', 'review', 'done']);

    const taskRes = await post('/tasks', {
      project_id: project.id,
      title: 'Add RBAC',
      description: 'Restrict admin routes.',
    });
    expect(taskRes.status).toBe(201);
    const task = (await taskRes.json()) as {
      id: string;
      current_lane_id: string;
      artifact: { artifact_version: number; transitions: unknown[] };
    };
    expect(task.current_lane_id).toBe(byOrder[0]);
    expect(task.artifact.artifact_version).toBe(ARTIFACT_VERSION);

    // Backlog → Implementation
    let r = await post(`/tasks/${task.id}/transition`, { to_lane_id: byOrder[1] });
    expect(r.status).toBe(200);

    // Try to skip a lane (Implementation → Done) — must fail with 422 + reason
    r = await post(`/tasks/${task.id}/transition`, { to_lane_id: byOrder[3] });
    expect(r.status).toBe(422);
    expect(await r.json()).toMatchObject({
      error: 'transition-rejected',
      details: { reason: 'target-not-adjacent' },
    });

    // Implementation → Review → Done
    r = await post(`/tasks/${task.id}/transition`, { to_lane_id: byOrder[2] });
    expect(r.status).toBe(200);
    r = await post(`/tasks/${task.id}/transition`, { to_lane_id: byOrder[3] });
    expect(r.status).toBe(200);

    // Inspect final state
    const finalRes = await get(`/tasks/${task.id}`);
    expect(finalRes.status).toBe(200);
    const final = (await finalRes.json()) as {
      task: {
        current_lane_id: string;
        artifact: { transitions: { from: string; to: string }[] };
      };
      composed_context: { text: string; approx_token_count: number; composition_version: number };
    };

    expect(final.task.current_lane_id).toBe(byOrder[3]);
    expect(final.task.artifact.transitions).toHaveLength(3);
    expect(final.task.artifact.transitions.map((t) => [t.from, t.to])).toEqual([
      [byOrder[0], byOrder[1]],
      [byOrder[1], byOrder[2]],
      [byOrder[2], byOrder[3]],
    ]);

    expect(final.composed_context.composition_version).toBe(1);
    expect(final.composed_context.approx_token_count).toBeGreaterThan(0);
    expect(final.composed_context.text).toContain('# Project:');
    expect(final.composed_context.text).toContain('# Lane: done');
    expect(final.composed_context.text).toContain('# Task: Add RBAC');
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
