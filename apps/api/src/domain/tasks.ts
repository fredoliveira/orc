import {
  type ComposedContext,
  type Lane,
  type Project,
  type Skill,
  type Task,
  type TaskArtifact,
  type TaskCreate,
  type TransitionDecision,
  composeContext,
  emptyArtifact,
  evaluateTransition,
  newTaskId,
} from '@orc/shared';
import { eq, inArray } from 'drizzle-orm';
import { getDb, schema } from '../db/client.js';
import { toSkill, toTask } from './mappers.js';
import { getLane, getProject, listLanesForProject } from './projects.js';

export class DomainError extends Error {
  constructor(
    readonly code:
      | 'project-not-found'
      | 'task-not-found'
      | 'lane-not-found'
      | 'no-backlog-lane'
      | 'transition-rejected',
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export const createTask = async (input: TaskCreate): Promise<Task> => {
  const db = getDb();
  const project = await getProject(input.project_id);
  if (!project) throw new DomainError('project-not-found', `Project ${input.project_id} not found.`);

  const lanes = await listLanesForProject(input.project_id);
  const backlog = lanes.find((l) => l.order === 0);
  if (!backlog) {
    throw new DomainError('no-backlog-lane', `Project ${input.project_id} has no lane at order 0.`);
  }

  const id = newTaskId();
  const [row] = await db
    .insert(schema.tasks)
    .values({
      id,
      project_id: input.project_id,
      current_lane_id: backlog.id,
      status: 'active',
      title: input.title,
      description: input.description,
      artifact: emptyArtifact(),
    })
    .returning();
  if (!row) throw new Error('failed to insert task');
  return toTask(row);
};

export const getTask = async (id: string): Promise<Task | null> => {
  const db = getDb();
  const rows = await db.select().from(schema.tasks).where(eq(schema.tasks.id, id)).limit(1);
  return rows[0] ? toTask(rows[0]) : null;
};

export interface TaskWithContext {
  task: Task;
  composed_context: ComposedContext;
}

export const getTaskWithContext = async (id: string): Promise<TaskWithContext | null> => {
  const task = await getTask(id);
  if (!task) return null;
  const project = await getProject(task.project_id);
  if (!project) throw new DomainError('project-not-found', `Project ${task.project_id} not found.`);
  const lane = await getLane(task.current_lane_id);
  if (!lane) throw new DomainError('lane-not-found', `Lane ${task.current_lane_id} not found.`);

  const skills = await loadSkills(lane.skill_refs);
  const composed_context = composeContext({ project, lane, skills, task });
  return { task, composed_context };
};

const loadSkills = async (ids: ReadonlyArray<string>): Promise<Skill[]> => {
  if (ids.length === 0) return [];
  const db = getDb();
  const rows = await db.select().from(schema.skills).where(inArray(schema.skills.id, [...ids]));
  const byId = new Map(rows.map((r) => [r.id, toSkill(r)]));
  return ids.flatMap((id) => {
    const s = byId.get(id);
    return s ? [s] : [];
  });
};

/**
 * Append-only transition: never mutates an existing artifact entry,
 * only pushes a new transition record and updates the current_lane_id
 * + status fields.
 */
export const requestTransition = async (
  taskId: string,
  targetLaneId: string,
): Promise<{ task: Task; decision: TransitionDecision }> => {
  const db = getDb();
  const task = await getTask(taskId);
  if (!task) throw new DomainError('task-not-found', `Task ${taskId} not found.`);

  const lanes = await listLanesForProject(task.project_id);
  const decision = evaluateTransition(task, targetLaneId, lanes);
  if (!decision.ok) {
    throw new DomainError('transition-rejected', decision.message, { reason: decision.reason });
  }

  const at = new Date().toISOString();
  const updatedArtifact: TaskArtifact = {
    ...task.artifact,
    transitions: [
      ...task.artifact.transitions,
      { from: decision.from.id, to: decision.to.id, at },
    ],
  };

  const [updated] = await db
    .update(schema.tasks)
    .set({
      current_lane_id: decision.to.id,
      artifact: updatedArtifact,
      updated_at: at,
    })
    .where(eq(schema.tasks.id, taskId))
    .returning();
  if (!updated) throw new Error('failed to update task');

  return { task: toTask(updated), decision };
};
