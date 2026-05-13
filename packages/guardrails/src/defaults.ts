import { GuardrailRegistry } from './registry.js';
import { externalCommand } from './checks/external-command.js';
import { noDisallowedDeps } from './checks/no-disallowed-deps.js';
import { noSecretsInDiff } from './checks/no-secrets-in-diff.js';
import { summaryCompleteness } from './checks/summary-completeness.js';
import { summaryPresent } from './checks/summary-present.js';
import { testsPass } from './checks/tests-pass.js';

/**
 * Build a fresh registry pre-populated with every built-in check the
 * v1 plan ships (impl plan §M2, then §M4). Tests can construct their
 * own registry to install or override individual checks in isolation.
 */
export const buildDefaultRegistry = (): GuardrailRegistry => {
  const r = new GuardrailRegistry();
  r.register('summary-present', summaryPresent);
  r.register('summary-completeness', summaryCompleteness);
  r.register('no-secrets-in-diff', noSecretsInDiff);
  r.register('no-disallowed-deps', noDisallowedDeps);
  r.register('tests-pass', testsPass);
  r.register('external-command', externalCommand);
  return r;
};

export const defaultRegistry: GuardrailRegistry = buildDefaultRegistry();
