import type { Guardrail } from '../types.js';

/**
 * Patterns chosen for high signal at v1. Each entry is a (label,
 * regex) pair so failure details can name *what* was matched without
 * echoing the secret itself back into the artifact. Order matters —
 * specific patterns come before the generic high-entropy fallback so
 * that a matched AWS key is labeled as such, not as "generic high
 * entropy string".
 */
const PATTERNS: ReadonlyArray<readonly [string, RegExp]> = [
  ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/g],
  ['AWS secret key', /\baws_secret_access_key\s*[:=]\s*['"][A-Za-z0-9/+=]{40}['"]/gi],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{36,251}\b/g],
  ['GitLab token', /\bglpat-[A-Za-z0-9_-]{20,}\b/g],
  ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/g],
  ['Stripe live key', /\bsk_live_[0-9a-zA-Z]{24,}\b/g],
  ['Anthropic key', /\bsk-ant-[a-z0-9-]{20,}\b/g],
  ['OpenAI key', /\bsk-[A-Za-z0-9]{20,}\b/g],
  ['Private key block', /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY-----/g],
  ['JWT', /\beyJ[A-Za-z0-9_=-]{10,}\.eyJ[A-Za-z0-9_=-]{10,}\.[A-Za-z0-9._=-]{10,}\b/g],
];

/** Lines starting with `+` in a unified diff, minus the `+++ a/...` header. */
const ADDED_LINES = /^\+(?!\+\+)(.*)$/gm;

/**
 * Scans the latest implementation's `diff_content` for known secret
 * patterns. Only looks at added lines so we don't false-flag secrets
 * being *removed* from a file.
 *
 * If the agent didn't include `diff_content` on submission, the check
 * fails — checks are attached to enforce, not decorate. Either provide
 * the diff or remove the criterion from the lane.
 */
export const noSecretsInDiff: Guardrail = async ({ taskArtifact }) => {
  const latest = taskArtifact.implementations.at(-1);
  if (!latest) {
    return {
      result: 'fail',
      details:
        'No implementation attempts have been submitted on this task. Submit one (with diff_content) before requesting this transition.',
    };
  }
  if (!latest.diff_content) {
    return {
      result: 'fail',
      details:
        `Attempt ${latest.attempt} did not include diff_content, which this check requires. Either populate diff_content on submission or remove no-secrets-in-diff from this lane.`,
    };
  }

  const addedLines: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = ADDED_LINES.exec(latest.diff_content)) !== null) {
    addedLines.push(m[1] ?? '');
  }
  const haystack = addedLines.join('\n');

  const findings: Array<{ label: string; line: number }> = [];
  for (const [label, pattern] of PATTERNS) {
    const lines = haystack.split('\n');
    lines.forEach((line, idx) => {
      pattern.lastIndex = 0;
      if (pattern.test(line)) findings.push({ label, line: idx + 1 });
    });
  }

  if (findings.length === 0) {
    return {
      result: 'pass',
      details: `Scanned ${addedLines.length} added line(s) against ${PATTERNS.length} secret patterns. No matches.`,
    };
  }

  const summary = findings
    .map((f) => `  - ${f.label} on added-line ${f.line}`)
    .join('\n');
  return {
    result: 'fail',
    details: `Found ${findings.length} potential secret(s) in the diff. To pass: remove the secret from the diff, rotate it if it was real, and resubmit.\n${summary}`,
  };
};
