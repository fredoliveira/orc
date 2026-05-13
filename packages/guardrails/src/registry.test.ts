import { describe, expect, it } from 'bun:test';
import { GuardrailNotFoundError, GuardrailRegistry, buildDefaultRegistry } from './index.js';

describe('GuardrailRegistry', () => {
  it('rejects duplicate registration', () => {
    const r = new GuardrailRegistry();
    const dummy = async () => ({ result: 'pass' as const, details: '' });
    r.register('x', dummy);
    expect(() => r.register('x', dummy)).toThrow(/already registered/);
  });

  it('throws GuardrailNotFoundError on unknown lookup', () => {
    const r = new GuardrailRegistry();
    expect(() => r.get('nope')).toThrow(GuardrailNotFoundError);
  });

  it('default registry exposes summary-present', () => {
    const r = buildDefaultRegistry();
    expect(r.has('summary-present')).toBe(true);
    expect(r.names()).toContain('summary-present');
  });
});
