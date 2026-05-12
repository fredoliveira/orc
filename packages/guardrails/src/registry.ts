import type { Guardrail } from './types.js';

export class GuardrailNotFoundError extends Error {
  constructor(public readonly guardrailName: string) {
    super(`No guardrail registered under name "${guardrailName}".`);
  }
}

export class GuardrailRegistry {
  private readonly impls = new Map<string, Guardrail>();

  register(name: string, impl: Guardrail): this {
    if (this.impls.has(name)) {
      throw new Error(`Guardrail "${name}" is already registered.`);
    }
    this.impls.set(name, impl);
    return this;
  }

  get(name: string): Guardrail {
    const impl = this.impls.get(name);
    if (!impl) throw new GuardrailNotFoundError(name);
    return impl;
  }

  has(name: string): boolean {
    return this.impls.has(name);
  }

  names(): string[] {
    return [...this.impls.keys()].sort();
  }
}
