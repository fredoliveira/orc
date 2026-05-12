import { z } from 'zod';

/**
 * A criterion attached to a lane. Either the bare check name, or
 * `{ guardrail, config }` when a particular usage needs parameters.
 * Available names refer to built-in implementations in code — there is
 * no separate "guardrails" table.
 */
export const CheckSpec = z.union([
  z.string().min(1),
  z.object({
    guardrail: z.string().min(1),
    config: z.record(z.string(), z.unknown()).optional(),
  }),
]);
export type CheckSpec = z.infer<typeof CheckSpec>;

export const normalizeCheckSpec = (
  spec: CheckSpec,
): { guardrail: string; config?: Record<string, unknown> } =>
  typeof spec === 'string' ? { guardrail: spec } : spec;
