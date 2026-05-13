import { z } from 'zod';
import { ProjectId } from '../ids.js';

export const Project = z.object({
  id: ProjectId,
  name: z.string().min(1).max(200),
  context: z.string(),
  /**
   * Per spec §4.4 / plan §M4, the simplest representation that works:
   * a list of disallowed dep identifiers stored directly on Project.
   * Format is the natural identifier for the ecosystem
   * (`libfoo@1.2.3`, `gpl-3.0`, `bin:strace`). The `no-disallowed-deps`
   * check compares implementation `deps_added` against this list.
   */
  disallowed_deps: z.array(z.string()),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});
export type Project = z.infer<typeof Project>;

export const ProjectCreate = z.object({
  name: z.string().min(1).max(200),
  context: z.string().default(''),
  disallowed_deps: z.array(z.string()).default([]),
});
export type ProjectCreate = z.infer<typeof ProjectCreate>;

export const ProjectUpdate = z.object({
  name: z.string().min(1).max(200).optional(),
  context: z.string().optional(),
  disallowed_deps: z.array(z.string()).optional(),
});
export type ProjectUpdate = z.infer<typeof ProjectUpdate>;
