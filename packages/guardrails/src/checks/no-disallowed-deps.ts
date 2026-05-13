import type { Guardrail } from '../types.js';

/**
 * Fails if any `deps_added` on the latest implementation appears on
 * the project's disallowed list. Matching is exact on the dep
 * identifier — `libfoo@1.2.3` and `libfoo@1.2.4` are distinct entries.
 * Projects that want broader matching (any version of a package) can
 * pin the identifier without a version, e.g. `libfoo`.
 */
export const noDisallowedDeps: Guardrail = async ({ taskArtifact, project }) => {
  const latest = taskArtifact.implementations.at(-1);
  if (!latest) {
    return {
      result: 'fail',
      details: 'No implementation attempts have been submitted on this task.',
    };
  }
  if (latest.deps_added === undefined) {
    return {
      result: 'fail',
      details: `Attempt ${latest.attempt} did not include deps_added, which this check requires. Either populate deps_added on submission (an empty list is acceptable when no deps were added) or remove no-disallowed-deps from this lane.`,
    };
  }

  if (project.disallowed_deps.length === 0) {
    return {
      result: 'pass',
      details: `Project has no disallowed_deps configured; nothing to compare ${latest.deps_added.length} added dep(s) against.`,
    };
  }

  const disallowed = new Set(project.disallowed_deps);
  const violations = latest.deps_added.filter((d) => disallowed.has(d));

  if (violations.length === 0) {
    return {
      result: 'pass',
      details: `None of the ${latest.deps_added.length} added dep(s) match the project's disallowed list (${project.disallowed_deps.length} entries).`,
    };
  }

  return {
    result: 'fail',
    details: `Found ${violations.length} disallowed dep(s): ${violations.join(', ')}. To pass: replace or upgrade these dependencies and resubmit.`,
  };
};
