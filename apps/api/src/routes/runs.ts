import { RunId } from '@orc/shared';
import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { z } from 'zod';
import { getRun } from '../domain/runs.js';

export const runsRoutes = new Hono();

runsRoutes.get('/:id', zValidator('param', z.object({ id: RunId })), async (c) => {
  const { id } = c.req.valid('param');
  const result = await getRun(id);
  if (!result) return c.json({ error: 'run-not-found' }, 404);
  return c.json(result);
});
