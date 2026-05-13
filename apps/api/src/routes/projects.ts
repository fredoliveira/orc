import { CheckSpec, LaneId, ProjectCreate, ProjectId, ProjectUpdate, SkillId } from '@orc/shared';
import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { z } from 'zod';
import {
  createProject,
  getProject,
  listLanesForProject,
  listProjects,
  updateLane,
  updateProject,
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

projectsRoutes.put(
  '/:id',
  zValidator('param', z.object({ id: ProjectId })),
  zValidator('json', ProjectUpdate),
  async (c) => {
    const { id } = c.req.valid('param');
    const project = await updateProject(id, c.req.valid('json'));
    if (!project) return c.json({ error: 'project-not-found' }, 404);
    return c.json(project);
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

const LaneUpdateBody = z
  .object({
    name: z.string().min(1).max(100).optional(),
    purpose: z.string().optional(),
    entry_criteria: z.array(CheckSpec).optional(),
    exit_criteria: z.array(CheckSpec).optional(),
    skill_refs: z.array(SkillId).optional(),
    tools: z.array(z.string().min(1)).optional(),
  })
  .strict();

projectsRoutes.put(
  '/:id/lanes/:lane_id',
  zValidator('param', z.object({ id: ProjectId, lane_id: LaneId })),
  zValidator('json', LaneUpdateBody),
  async (c) => {
    const { lane_id } = c.req.valid('param');
    const lane = await updateLane(lane_id, c.req.valid('json'));
    if (!lane) return c.json({ error: 'lane-not-found' }, 404);
    return c.json(lane);
  },
);
