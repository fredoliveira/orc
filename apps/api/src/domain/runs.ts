import {
  type ComposedContext,
  composeContext,
  newRunId,
} from '@orc/shared';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '../db/client.js';
import type { RunRow } from '../db/schema.js';
import { DomainError, getTask } from './tasks.js';
import { getLane, getProject } from './projects.js';
import { toSkill } from './mappers.js';
import { inArray } from 'drizzle-orm';

export interface Run {
  id: string;
  task_id: string;
  lane_id: string;
  composed_text: string;
  composition_version: number;
  approx_token_count: number;
  created_at: string;
}

const toRun = (row: RunRow): Run => ({ ...row, created_at: new Date(row.created_at).toISOString() });

const composedFromRun = (run: Run): ComposedContext => ({
  text: run.composed_text,
  composition_version: run.composition_version as 1,
  approx_token_count: run.approx_token_count,
});

/**
 * Open a run snapshot for a task. Composes the context once at this
 * moment and persists the bytes. Subsequent reads under this run id
 * return identical bytes regardless of later edits to the project,
 * lane, or skill records (spec §3, impl plan §M2).
 */
export const openRun = async (
  taskId: string,
): Promise<{ run: Run; composed_context: ComposedContext }> => {
  const db = getDb();
  const task = await getTask(taskId);
  if (!task) throw new DomainError('task-not-found', `Task ${taskId} not found.`);

  const project = await getProject(task.project_id);
  if (!project) throw new DomainError('project-not-found', `Project ${task.project_id} not found.`);
  const lane = await getLane(task.current_lane_id);
  if (!lane) throw new DomainError('lane-not-found', `Lane ${task.current_lane_id} not found.`);

  const skills =
    lane.skill_refs.length === 0
      ? []
      : (await db
          .select()
          .from(schema.skills)
          .where(inArray(schema.skills.id, [...lane.skill_refs]))).map(toSkill);

  const composed = composeContext({ project, lane, skills, task });

  const id = newRunId();
  const [row] = await db
    .insert(schema.runs)
    .values({
      id,
      task_id: task.id,
      lane_id: lane.id,
      composed_text: composed.text,
      composition_version: composed.composition_version,
      approx_token_count: composed.approx_token_count,
    })
    .returning();
  if (!row) throw new Error('failed to insert run');

  return { run: toRun(row), composed_context: composed };
};

export const getRun = async (
  id: string,
): Promise<{ run: Run; composed_context: ComposedContext } | null> => {
  const db = getDb();
  const rows = await db.select().from(schema.runs).where(eq(schema.runs.id, id)).limit(1);
  if (!rows[0]) return null;
  const run = toRun(rows[0]);
  return { run, composed_context: composedFromRun(run) };
};
