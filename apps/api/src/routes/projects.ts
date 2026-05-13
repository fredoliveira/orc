import { ProjectCreate, ProjectId } from '@orc/shared';
import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { z } from 'zod';
import {
  createProject,
  getProject,
  listLanesForProject,
  listProjects,
} from '../domain/projects.js';
import { listTasksForProject } from '../domain/tasks.js';

export const projectsRoutes = new Hono();

projectsRoutes.get('/', async (c) => {
  const projects = await listProjects();
  return c.json({ projects });
});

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

projectsRoutes.get(
  '/:id/tasks',
  zValidator('param', z.object({ id: ProjectId })),
  async (c) => {
    const { id } = c.req.valid('param');
    const project = await getProject(id);
    if (!project) return c.json({ error: 'project-not-found' }, 404);
    const tasks = await listTasksForProject(id);
    return c.json({ tasks });
  },
);
