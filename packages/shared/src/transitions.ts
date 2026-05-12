import type { Lane } from './schemas/lane.js';
import type { Task } from './schemas/task.js';

/**
 * Outcome of evaluating a requested transition. Encoded explicitly
 * because "checks passed" must not silently mean "any move is allowed"
 * (plan §"Durable surfaces").
 */
export type TransitionDecision =
  | { ok: true; from: Lane; to: Lane }
  | { ok: false; reason: TransitionRejectionReason; message: string };

export type TransitionRejectionReason =
  | 'unknown-target-lane'
  | 'target-not-adjacent'
  | 'target-is-source'
  | 'task-blocked'
  | 'wrong-project';

/**
 * In v1 a task can only move forward by one lane in its project's
 * lifecycle. Backward moves, skipping, and cross-project moves are
 * rejected. A blocked task cannot transition until the underlying
 * failed checks are addressed (status flipped back to active by an
 * accepted retry).
 *
 * Guardrail evaluation is layered on top in M2 — this function only
 * checks shape and adjacency.
 */
export const evaluateTransition = (
  task: Task,
  targetLaneId: string,
  lanesInProject: ReadonlyArray<Lane>,
): TransitionDecision => {
  const target = lanesInProject.find((l) => l.id === targetLaneId);
  if (!target) {
    return {
      ok: false,
      reason: 'unknown-target-lane',
      message: `Lane ${targetLaneId} does not exist in this project.`,
    };
  }
  if (target.project_id !== task.project_id) {
    return {
      ok: false,
      reason: 'wrong-project',
      message: 'Target lane belongs to a different project.',
    };
  }
  const source = lanesInProject.find((l) => l.id === task.current_lane_id);
  if (!source) {
    return {
      ok: false,
      reason: 'unknown-target-lane',
      message: `Task references lane ${task.current_lane_id}, which is not in the supplied lane set.`,
    };
  }
  if (source.id === target.id) {
    return {
      ok: false,
      reason: 'target-is-source',
      message: 'Task is already in the target lane.',
    };
  }
  if (task.status === 'blocked') {
    return {
      ok: false,
      reason: 'task-blocked',
      message:
        'Task is blocked. Address the failed checks (submit a new implementation attempt that flips status back to active) before moving it.',
    };
  }
  if (target.order !== source.order + 1) {
    return {
      ok: false,
      reason: 'target-not-adjacent',
      message: `Only forward moves of one lane are allowed in v1. From order ${source.order} to ${target.order} is not adjacent.`,
    };
  }
  return { ok: true, from: source, to: target };
};
