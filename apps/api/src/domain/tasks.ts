import {
  type CheckEntry,
  type ComposedContext,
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
import { type GuardrailRegistry, defaultRegistry } from '@orc/guardrails';
import { eq, inArray } from 'drizzle-orm';
import { getDb, schema } from '../db/client.js';
import { evaluateCriteria } from './engine.js';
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

export const listTasksForProject = async (projectId: string): Promise<Task[]> => {
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.tasks)
    .where(eq(schema.tasks.project_id, projectId))
    .orderBy(schema.tasks.created_at);
  return rows.map(toTask);
};

export interface SubmitImplementationInput {
  diff_ref: string;
  summary: string;
  files_touched?: string[];
  diff_content?: string;
  deps_added?: string[];
  tests?: { passed: boolean; total?: number; failed?: number; output?: string };
}

/**
 * Append an implementation attempt to the task artifact and flip
 * `blocked` → `active` so the agent can retry the next transition.
 * The attempt counter is monotonic and computed server-side; clients
 * cannot skip or rewind it.
 */
export const submitImplementation = async (
  taskId: string,
  input: SubmitImplementationInput,
): Promise<Task> => {
  const db = getDb();
  const task = await getTask(taskId);
  if (!task) throw new DomainError('task-not-found', `Task ${taskId} not found.`);

  const lastAttempt = task.artifact.implementations.at(-1)?.attempt ?? 0;
  const submitted_at = new Date().toISOString();
  const updatedArtifact: TaskArtifact = {
    ...task.artifact,
    implementations: [
      ...task.artifact.implementations,
      {
        attempt: lastAttempt + 1,
        submitted_at,
        diff_ref: input.diff_ref,
        summary: input.summary,
        files_touched: input.files_touched ?? [],
        ...(input.diff_content !== undefined ? { diff_content: input.diff_content } : {}),
        ...(input.deps_added !== undefined ? { deps_added: input.deps_added } : {}),
        ...(input.tests !== undefined ? { tests: input.tests } : {}),
      },
    ],
  };

  const [updated] = await db
    .update(schema.tasks)
    .set({ status: 'active', artifact: updatedArtifact, updated_at: submitted_at })
    .where(eq(schema.tasks.id, taskId))
    .returning();
  if (!updated) throw new Error('failed to update task');
  return toTask(updated);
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

export interface TransitionOutcome {
  task: Task;
  decision: TransitionDecision;
  /** Check entries appended by this transition attempt. */
  ran_checks: CheckEntry[];
  /** True when one or more checks failed and the task is now blocked. */
  blocked: boolean;
}

/**
 * Append-only transition: runs criteria, never mutates existing
 * artifact entries, and decides whether the task advances or sits
 * blocked.
 *
 * On all checks pass:
 *   current_lane_id = target, status = active, transition recorded.
 *
 * On any check fail (spec §4.3 — "PREVENTED an attempted transition"):
 *   current_lane_id stays at source, status = blocked, the transition
 *   entry carries blocked_by listing the failed guardrails. The agent
 *   reads the artifact, addresses the failures, submits a new
 *   implementation (which flips status active so retry can proceed),
 *   and tries the transition again.
 */
export const requestTransition = async (
  taskId: string,
  targetLaneId: string,
  registry: GuardrailRegistry = defaultRegistry,
): Promise<TransitionOutcome> => {
  const db = getDb();
  const task = await getTask(taskId);
  if (!task) throw new DomainError('task-not-found', `Task ${taskId} not found.`);

  const lanes = await listLanesForProject(task.project_id);
  const decision = evaluateTransition(task, targetLaneId, lanes);
  if (!decision.ok) {
    throw new DomainError('transition-rejected', decision.message, { reason: decision.reason });
  }
  const { from: source, to: target } = decision;

  const project = await getProject(task.project_id);
  if (!project) throw new DomainError('project-not-found', `Project ${task.project_id} not found.`);

  // Compose against the source lane — that is the frame the task is
  // operating in right now. Splitting source/target composition for
  // entry vs. exit checks is reasonable future work; deferred until a
  // real LLM-judge check needs it (M4).
  const skills = await loadSkills(source.skill_refs);
  const composed = composeContext({ project, lane: source, skills, task });

  const projectFrame = { id: project.id, disallowed_deps: project.disallowed_deps };
  const exitChecks = await evaluateCriteria({
    criteria: source.exit_criteria,
    laneId: source.id,
    composedContext: composed.text,
    artifact: task.artifact,
    registry,
    project: projectFrame,
  });
  const entryChecks = await evaluateCriteria({
    criteria: target.entry_criteria,
    laneId: target.id,
    composedContext: composed.text,
    artifact: task.artifact,
    registry,
    project: projectFrame,
  });
  const ran_checks = [...exitChecks, ...entryChecks];
  const failed = ran_checks.filter((c) => c.result === 'fail');
  const blocked = failed.length > 0;

  const at = new Date().toISOString();
  const updatedArtifact: TaskArtifact = {
    ...task.artifact,
    checks: [...task.artifact.checks, ...ran_checks],
    transitions: [
      ...task.artifact.transitions,
      {
        from: source.id,
        to: target.id,
        at,
        ...(blocked ? { blocked_by: failed.map((c) => c.guardrail) } : {}),
      },
    ],
  };

  const [updated] = await db
    .update(schema.tasks)
    .set({
      current_lane_id: blocked ? source.id : target.id,
      status: blocked ? 'blocked' : 'active',
      artifact: updatedArtifact,
      updated_at: at,
    })
    .where(eq(schema.tasks.id, taskId))
    .returning();
  if (!updated) throw new Error('failed to update task');

  return { task: toTask(updated), decision, ran_checks, blocked };
};
