import type { Guardrail } from '../types.js';

/**
 * The most recent implementation attempt must carry a non-empty
 * summary. The first built-in (plan §M2). Deliberately the lowest bar
 * a transition can clear.
 *
 * Fails if:
 * - no implementation attempts have been submitted yet
 * - the latest attempt's summary is empty or whitespace-only
 */
export const summaryPresent: Guardrail = async ({ taskArtifact }) => {
  const latest = taskArtifact.implementations[taskArtifact.implementations.length - 1];
  if (!latest) {
    return {
      result: 'fail',
      details:
        'No implementation attempts have been submitted on this task. Submit one (with a non-empty summary) before requesting this transition.',
    };
  }
  if (latest.summary.trim().length === 0) {
    return {
      result: 'fail',
      details: `Attempt ${latest.attempt} has an empty summary. Provide a summary that describes what changed and why before retrying.`,
    };
  }
  return {
    result: 'pass',
    details: `Attempt ${latest.attempt} carries a non-empty summary (${latest.summary.length} chars).`,
  };
};
