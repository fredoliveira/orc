import { LaneId, TaskCreate, TaskId, TestsResult } from '@orc/shared';
import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { z } from 'zod';
import { openRun } from '../domain/runs.js';
import {
  DomainError,
  createTask,
  getTaskWithContext,
  requestTransition,
  submitImplementation,
} from '../domain/tasks.js';

export const tasksRoutes = new Hono();

tasksRoutes.post('/', zValidator('json', TaskCreate), async (c) => {
  try {
    const task = await createTask(c.req.valid('json'));
    return c.json(task, 201);
  } catch (err) {
    if (err instanceof DomainError && err.code === 'project-not-found') {
      return c.json({ error: err.code, message: err.message }, 404);
    }
    throw err;
  }
});

tasksRoutes.get('/:id', zValidator('param', z.object({ id: TaskId })), async (c) => {
  const { id } = c.req.valid('param');
  const result = await getTaskWithContext(id);
  if (!result) return c.json({ error: 'task-not-found' }, 404);
  return c.json(result);
});

tasksRoutes.post('/:id/runs', zValidator('param', z.object({ id: TaskId })), async (c) => {
  const { id } = c.req.valid('param');
  try {
    const result = await openRun(id);
    return c.json(result, 201);
  } catch (err) {
    if (err instanceof DomainError && err.code === 'task-not-found') {
      return c.json({ error: err.code, message: err.message }, 404);
    }
    throw err;
  }
});

const ImplementationBody = z.object({
  diff_ref: z.string().min(1),
  summary: z.string(),
  files_touched: z.array(z.string()).optional(),
  diff_content: z.string().optional(),
  deps_added: z.array(z.string()).optional(),
  tests: TestsResult.optional(),
});

tasksRoutes.post(
  '/:id/implementations',
  zValidator('param', z.object({ id: TaskId })),
  zValidator('json', ImplementationBody),
  async (c) => {
    const { id } = c.req.valid('param');
    try {
      const task = await submitImplementation(id, c.req.valid('json'));
      return c.json(task, 201);
    } catch (err) {
      if (err instanceof DomainError && err.code === 'task-not-found') {
        return c.json({ error: err.code, message: err.message }, 404);
      }
      throw err;
    }
  },
);

const TransitionBody = z.object({ to_lane_id: LaneId });

tasksRoutes.post(
  '/:id/transition',
  zValidator('param', z.object({ id: TaskId })),
  zValidator('json', TransitionBody),
  async (c) => {
    const { id } = c.req.valid('param');
    const { to_lane_id } = c.req.valid('json');
    try {
      const result = await requestTransition(id, to_lane_id);
      return c.json(result);
    } catch (err) {
      if (err instanceof DomainError) {
        if (err.code === 'transition-rejected') {
          return c.json({ error: err.code, message: err.message, details: err.details }, 422);
        }
        if (err.code === 'task-not-found') {
          return c.json({ error: err.code, message: err.message }, 404);
        }
      }
      throw err;
    }
  },
);
