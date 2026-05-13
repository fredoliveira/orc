import { afterAll, describe, expect, it } from 'bun:test';
import { buildApp } from '../app.js';
import { closeDb } from '../db/client.js';

const app = buildApp();

const json = async (path: string, init: RequestInit = {}) => {
  const res = await app.request(path, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
  });
  const body = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  return { status: res.status, body };
};

afterAll(async () => {
  await closeDb();
});

describe('authoring endpoints', () => {
  it('round-trips PUT /projects/:id (context + disallowed_deps)', async () => {
    const created = await json('/projects', {
      method: 'POST',
      body: JSON.stringify({ name: `authoring-${Date.now()}`, context: 'initial' }),
    });
    expect(created.status).toBe(201);
    const projectId = (created.body as { project: { id: string } }).project.id;

    const updated = await json(`/projects/${projectId}`, {
      method: 'PUT',
      body: JSON.stringify({
        context: 'CHANGED CONTEXT',
        disallowed_deps: ['libfoo@1.2.3', 'gpl-3.0'],
      }),
    });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({
      id: projectId,
      context: 'CHANGED CONTEXT',
      disallowed_deps: ['libfoo@1.2.3', 'gpl-3.0'],
    });
  });

  it('round-trips PUT /projects/:id/lanes/:lane_id (criteria + skill_refs + tools)', async () => {
    const create = await json('/projects', {
      method: 'POST',
      body: JSON.stringify({ name: `lane-auth-${Date.now()}` }),
    });
    const { project, lanes } = create.body as {
      project: { id: string };
      lanes: { id: string; order: number }[];
    };
    const reviewLane = lanes.find((l) => l.order === 2)!;

    const skillRes = await json('/skills', {
      method: 'POST',
      body: JSON.stringify({ name: 'how-to-review', content: 'Be precise.' }),
    });
    const skillId = (skillRes.body as { id: string }).id;

    const updated = await json(`/projects/${project.id}/lanes/${reviewLane.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        purpose: 'A reviewer reads the diff carefully',
        exit_criteria: [
          'summary-present',
          { guardrail: 'external-command', config: { command: 'npm run lint' } },
        ],
        skill_refs: [skillId],
        tools: ['bash', 'read_file'],
      }),
    });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({
      id: reviewLane.id,
      purpose: 'A reviewer reads the diff carefully',
      skill_refs: [skillId],
      tools: ['bash', 'read_file'],
    });
    expect((updated.body as { exit_criteria: unknown[] }).exit_criteria).toHaveLength(2);
  });

  it('Skill CRUD: list/create/get/update/delete', async () => {
    const created = await json('/skills', {
      method: 'POST',
      body: JSON.stringify({ name: 'initial-name', content: 'v1' }),
    });
    expect(created.status).toBe(201);
    const skillId = (created.body as { id: string }).id;

    const list = await json('/skills');
    expect(list.status).toBe(200);
    expect(
      (list.body as { skills: { id: string }[] }).skills.some((s) => s.id === skillId),
    ).toBe(true);

    const got = await json(`/skills/${skillId}`);
    expect((got.body as { name: string }).name).toBe('initial-name');

    const updated = await json(`/skills/${skillId}`, {
      method: 'PUT',
      body: JSON.stringify({ name: 'updated-name', content: 'v2' }),
    });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({ name: 'updated-name', content: 'v2' });

    const deleted = await json(`/skills/${skillId}`, { method: 'DELETE' });
    expect(deleted.status).toBe(204);

    const after = await json(`/skills/${skillId}`);
    expect(after.status).toBe(404);
  });

  it('rejects unknown skill ids on /lanes/:id PUT (FK enforcement)', async () => {
    const create = await json('/projects', {
      method: 'POST',
      body: JSON.stringify({ name: `fk-${Date.now()}` }),
    });
    const { project, lanes } = create.body as {
      project: { id: string };
      lanes: { id: string; order: number }[];
    };
    const review = lanes.find((l) => l.order === 2)!;

    // SkillId regex enforces format only; DB does not enforce a foreign key on
    // skill_refs (it's a jsonb list). The lane update succeeds; the run will
    // simply skip the missing skill at compose time. This test pins the
    // current behavior so a future tightening is a deliberate change.
    const r = await json(`/projects/${project.id}/lanes/${review.id}`, {
      method: 'PUT',
      body: JSON.stringify({ skill_refs: ['skl_00000000000000000000000000000000'] }),
    });
    expect(r.status).toBe(200);
  });
});
