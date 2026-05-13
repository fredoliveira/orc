import type { CheckResult, TaskArtifact } from '@orc/shared';

export interface ProjectFrame {
  id: string;
  disallowed_deps: ReadonlyArray<string>;
}

export interface GuardrailInput {
  /** The full composed context text. Used by LLM-judge checks. */
  composedContext: string;
  /** The task's artifact — most deterministic checks read this directly. */
  taskArtifact: TaskArtifact;
  /** Per-criterion configuration from the lane's check spec. */
  config?: Record<string, unknown>;
  /**
   * The lane the criterion is attached to. Carried through so check
   * entries can be stamped with the lane that ran them — used in the
   * artifact's `checks[].lane` field.
   */
  laneId: string;
  /**
   * Narrow projection of the project record so checks like
   * `no-disallowed-deps` can read policy fields without parsing them
   * back out of the rendered composed context.
   */
  project: ProjectFrame;
}

export interface GuardrailResult {
  result: CheckResult;
  /**
   * What the check produced: explanation, evidence, what would need to
   * change to pass. Read directly by the operating agent on retry — if
   * an agent cannot act on this, the guardrail is under-specified
   * (spec §4.5).
   */
  details: string;
}

export type Guardrail = (input: GuardrailInput) => Promise<GuardrailResult>;
