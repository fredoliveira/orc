import { z } from 'zod';
import { ProjectId } from '../ids.js';

export const Project = z.object({
  id: ProjectId,
  name: z.string().min(1).max(200),
  context: z.string(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});
export type Project = z.infer<typeof Project>;

export const ProjectCreate = z.object({
  name: z.string().min(1).max(200),
  context: z.string().default(''),
});
export type ProjectCreate = z.infer<typeof ProjectCreate>;
