import { SkillId } from '@orc/shared';
import { zValidator } from '@hono/zod-validator';
import { Hono } from 'hono';
import { z } from 'zod';
import {
  createSkill,
  deleteSkill,
  getSkill,
  listSkills,
  updateSkill,
} from '../domain/skills.js';

const SkillCreateBody = z
  .object({
    name: z.string().min(1).max(200),
    content: z.string().default(''),
  })
  .strict();

const SkillUpdateBody = z
  .object({
    name: z.string().min(1).max(200).optional(),
    content: z.string().optional(),
  })
  .strict();

export const skillsRoutes = new Hono();

skillsRoutes.get('/', async (c) => {
  const skills = await listSkills();
  return c.json({ skills });
});

skillsRoutes.post('/', zValidator('json', SkillCreateBody), async (c) => {
  const skill = await createSkill(c.req.valid('json'));
  return c.json(skill, 201);
});

skillsRoutes.get('/:id', zValidator('param', z.object({ id: SkillId })), async (c) => {
  const { id } = c.req.valid('param');
  const skill = await getSkill(id);
  if (!skill) return c.json({ error: 'skill-not-found' }, 404);
  return c.json(skill);
});

skillsRoutes.put(
  '/:id',
  zValidator('param', z.object({ id: SkillId })),
  zValidator('json', SkillUpdateBody),
  async (c) => {
    const { id } = c.req.valid('param');
    const skill = await updateSkill(id, c.req.valid('json'));
    if (!skill) return c.json({ error: 'skill-not-found' }, 404);
    return c.json(skill);
  },
);

skillsRoutes.delete('/:id', zValidator('param', z.object({ id: SkillId })), async (c) => {
  const { id } = c.req.valid('param');
  const ok = await deleteSkill(id);
  if (!ok) return c.json({ error: 'skill-not-found' }, 404);
  return c.body(null, 204);
});
