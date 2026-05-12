import { GuardrailRegistry } from './registry.js';
import { summaryPresent } from './checks/summary-present.js';

/**
 * Build a fresh registry pre-populated with every built-in check the
 * v1 plan ships (impl plan §M2, then §M4). Tests can construct their
 * own registry to install or override individual checks in isolation.
 */
export const buildDefaultRegistry = (): GuardrailRegistry => {
  const r = new GuardrailRegistry();
  r.register('summary-present', summaryPresent);
  return r;
};

export const defaultRegistry: GuardrailRegistry = buildDefaultRegistry();
