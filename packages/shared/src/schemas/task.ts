import { z } from 'zod';
import { LaneId, ProjectId, TaskId } from '../ids.js';
import { TaskArtifact } from './artifact.js';

export const TaskStatus = z.enum(['active', 'blocked']);
export type TaskStatus = z.infer<typeof TaskStatus>;

export const Task = z.object({
  id: TaskId,
  project_id: ProjectId,
  current_lane_id: LaneId,
  status: TaskStatus,
  title: z.string().min(1).max(300),
  description: z.string(),
  artifact: TaskArtifact,
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});
export type Task = z.infer<typeof Task>;

export const TaskCreate = z.object({
  project_id: ProjectId,
  title: z.string().min(1).max(300),
  description: z.string().default(''),
});
export type TaskCreate = z.infer<typeof TaskCreate>;
