import type { Guardrail } from '../types.js';

/**
 * Reads the `tests` field on the latest implementation entry. The
 * submitting agent populates it — Orc does not run the tests itself.
 * (Running tests centrally is what the `external-command` check is
 * for; this one trusts agent-supplied results, which is appropriate
 * when the agent runs in a sandboxed runtime of its own.)
 */
export const testsPass: Guardrail = async ({ taskArtifact }) => {
  const latest = taskArtifact.implementations.at(-1);
  if (!latest) {
    return {
      result: 'fail',
      details: 'No implementation attempts have been submitted on this task.',
    };
  }
  if (!latest.tests) {
    return {
      result: 'fail',
      details: `Attempt ${latest.attempt} did not include test results. Submit with tests: { passed, total?, failed? } populated, or remove tests-pass from this lane.`,
    };
  }

  const { passed, total, failed, output } = latest.tests;
  if (passed) {
    const tally =
      total !== undefined
        ? ` (${total - (failed ?? 0)}/${total} passed)`
        : '';
    return { result: 'pass', details: `Tests reported as green${tally}.` };
  }

  const tally =
    failed !== undefined && total !== undefined
      ? ` ${failed}/${total} failed.`
      : '';
  const tail = output ? `\n\nTest output:\n${truncate(output, 4000)}` : '';
  return {
    result: 'fail',
    details: `Tests reported as failing.${tally} Address the failures and resubmit.${tail}`,
  };
};

const truncate = (s: string, max: number): string => {
  if (s.length <= max) return s;
  const half = Math.floor((max - 60) / 2);
  return `${s.slice(0, half)}\n[... ${s.length - 2 * half} chars truncated ...]\n${s.slice(-half)}`;
};
