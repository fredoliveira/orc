import { z } from 'zod';
import { LaneId } from '../ids.js';

export const ARTIFACT_VERSION = 1 as const;

export const TestsResult = z.object({
  passed: z.boolean(),
  total: z.number().int().nonnegative().optional(),
  failed: z.number().int().nonnegative().optional(),
  output: z.string().optional(),
});
export type TestsResult = z.infer<typeof TestsResult>;

export const ImplementationEntry = z.object({
  attempt: z.number().int().positive(),
  submitted_at: z.string().datetime(),
  diff_ref: z.string().min(1),
  summary: z.string(),
  files_touched: z.array(z.string()),
  /**
   * Optional fields the submitting agent populates so deterministic
   * checks (`no-secrets-in-diff`, `no-disallowed-deps`, `tests-pass`)
   * have something to read. Each is opt-in: if the agent omits it, the
   * matching check reports "no evidence" rather than throwing.
   */
  diff_content: z.string().optional(),
  deps_added: z.array(z.string()).optional(),
  tests: TestsResult.optional(),
});
export type ImplementationEntry = z.infer<typeof ImplementationEntry>;

export const CheckResult = z.enum(['pass', 'fail']);
export type CheckResult = z.infer<typeof CheckResult>;

export const CheckEntry = z.object({
  guardrail: z.string().min(1),
  lane: LaneId,
  result: CheckResult,
  evaluated_at: z.string().datetime(),
  details: z.string(),
});
export type CheckEntry = z.infer<typeof CheckEntry>;

export const TransitionEntry = z.object({
  from: LaneId,
  to: LaneId,
  at: z.string().datetime(),
  blocked_by: z.array(z.string()).optional(),
});
export type TransitionEntry = z.infer<typeof TransitionEntry>;

export const TaskArtifact = z.object({
  artifact_version: z.literal(ARTIFACT_VERSION),
  implementations: z.array(ImplementationEntry),
  checks: z.array(CheckEntry),
  transitions: z.array(TransitionEntry),
});
export type TaskArtifact = z.infer<typeof TaskArtifact>;

export const emptyArtifact = (): TaskArtifact => ({
  artifact_version: ARTIFACT_VERSION,
  implementations: [],
  checks: [],
  transitions: [],
});
