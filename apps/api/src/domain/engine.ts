import type { CheckEntry, CheckSpec, TaskArtifact } from '@orc/shared';
import { normalizeCheckSpec } from '@orc/shared';
import type { GuardrailRegistry, ProjectFrame } from '@orc/guardrails';

export interface EvaluateCriteriaArgs {
  criteria: ReadonlyArray<CheckSpec>;
  laneId: string;
  composedContext: string;
  artifact: TaskArtifact;
  registry: GuardrailRegistry;
  project: ProjectFrame;
}

/**
 * Run a list of check specs against the supplied context and return
 * one CheckEntry per criterion in order. Failures don't short-circuit
 * — every criterion runs and contributes to the artifact, because the
 * operating agent benefits from seeing the *complete* failure surface
 * on retry, not just the first thing that broke.
 */
export const evaluateCriteria = async ({
  criteria,
  laneId,
  composedContext,
  artifact,
  registry,
  project,
}: EvaluateCriteriaArgs): Promise<CheckEntry[]> => {
  const entries: CheckEntry[] = [];
  for (const spec of criteria) {
    const { guardrail, config } = normalizeCheckSpec(spec);
    const evaluated_at = new Date().toISOString();
    try {
      const impl = registry.get(guardrail);
      const out = await impl({
        composedContext,
        taskArtifact: artifact,
        config,
        laneId,
        project,
      });
      entries.push({
        guardrail,
        lane: laneId,
        result: out.result,
        evaluated_at,
        details: out.details,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      entries.push({
        guardrail,
        lane: laneId,
        result: 'fail',
        evaluated_at,
        details: `Guardrail threw while evaluating: ${message}`,
      });
    }
  }
  return entries;
};
