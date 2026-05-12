import { z } from 'zod';
import { LaneId, ProjectId, SkillId } from '../ids.js';
import { CheckSpec } from './check-spec.js';

export const Lane = z.object({
  id: LaneId,
  project_id: ProjectId,
  name: z.string().min(1).max(100),
  order: z.number().int().nonnegative(),
  purpose: z.string(),
  entry_criteria: z.array(CheckSpec),
  exit_criteria: z.array(CheckSpec),
  skill_refs: z.array(SkillId),
  tools: z.array(z.string().min(1)),
});
export type Lane = z.infer<typeof Lane>;

/**
 * Default lane set per spec §4.2. The lifecycle is encoded by `order`.
 * Lane bodies start blank; users author them in the control tower.
 */
export const DEFAULT_LANE_NAMES = ['backlog', 'implementation', 'review', 'done'] as const;
export type DefaultLaneName = (typeof DEFAULT_LANE_NAMES)[number];

export const DEFAULT_LANE_PURPOSES: Record<DefaultLaneName, string> = {
  backlog: 'Captured but not yet started. Tasks must be explicitly moved out to begin work.',
  implementation: 'An agent is working on the task.',
  review: 'Implementation is submitted; lane guardrails and reviewers evaluate it.',
  done: 'Shipped or otherwise concluded.',
};

/** Default Implementation → Review exit criteria, per spec §4.4. */
export const DEFAULT_IMPLEMENTATION_EXIT_CRITERIA: ReadonlyArray<CheckSpec> = ['summary-present'];
