import { ProjectCreate, ProjectId } from '@orc/shared';
import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { z } from 'zod';
import { createProject, getProject, listLanesForProject } from '../domain/projects.js';

export const projectsRoutes = new Hono();

projectsRoutes.post('/', zValidator('json', ProjectCreate), async (c) => {
  const input = c.req.valid('json');
  const result = await createProject(input);
  return c.json(result, 201);
});

projectsRoutes.get(
  '/:id',
  zValidator('param', z.object({ id: ProjectId })),
  async (c) => {
    const { id } = c.req.valid('param');
    const project = await getProject(id);
    if (!project) return c.json({ error: 'project-not-found' }, 404);
    const lanes = await listLanesForProject(id);
    return c.json({ project, lanes });
  },
);
