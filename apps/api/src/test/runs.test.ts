import { eq } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'bun:test';
import { buildApp } from '../app.js';
import { closeDb, getDb } from '../db/client.js';
import { schema } from '../db/client.js';

const app = buildApp();

const post = async (path: string, body?: unknown) =>
  app.request(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? null : JSON.stringify(body),
  });

const get = (path: string) => app.request(path);

afterAll(async () => {
  await closeDb();
});

const setupTask = async () => {
  const pRes = await post('/projects', {
    name: `run-snapshot-${Date.now()}`,
    context: 'ORIGINAL CONTEXT',
  });
  const p = (await pRes.json()) as { project: { id: string } };
  const tRes = await post('/tasks', {
    project_id: p.project.id,
    title: 'frozen task',
    description: 'd',
  });
  const task = (await tRes.json()) as { id: string };
  return { projectId: p.project.id, taskId: task.id };
};

describe('server-side run snapshot', () => {
  it('freezes composed context bytes even when the project is edited later', async () => {
    const { projectId, taskId } = await setupTask();

    const openRes = await post(`/tasks/${taskId}/runs`);
    expect(openRes.status).toBe(201);
    const opened = (await openRes.json()) as {
      run: { id: string };
      composed_context: { text: string; composition_version: number; approx_token_count: number };
    };
    expect(opened.composed_context.text).toContain('ORIGINAL CONTEXT');

    // Simulate a project-context edit landing mid-run. The plan's UI
    // endpoints arrive in M4 — for the test we mutate the DB directly,
    // which is exactly what the lock is supposed to protect against.
    await getDb()
      .update(schema.projects)
      .set({ context: 'NEW CONTEXT THAT THE RUN MUST NOT SEE' })
      .where(eq(schema.projects.id, projectId));

    const readBack = await get(`/runs/${opened.run.id}`);
    expect(readBack.status).toBe(200);
    const reread = (await readBack.json()) as { composed_context: { text: string } };

    expect(reread.composed_context.text).toBe(opened.composed_context.text);
    expect(reread.composed_context.text).toContain('ORIGINAL CONTEXT');
    expect(reread.composed_context.text).not.toContain('NEW CONTEXT');

    // A *new* run sees the new state — the lock is per-run, not global.
    const second = await post(`/tasks/${taskId}/runs`);
    const secondRun = (await second.json()) as { composed_context: { text: string } };
    expect(secondRun.composed_context.text).toContain('NEW CONTEXT');
    expect(secondRun.composed_context.text).not.toBe(opened.composed_context.text);
  });

  it('404s for an unknown run id', async () => {
    const r = await get('/runs/run_00000000000000000000000000000000');
    expect(r.status).toBe(404);
  });

  it('rejects malformed run ids at the edge', async () => {
    const r = await get('/runs/not-a-run-id');
    expect(r.status).toBe(400);
  });
});
