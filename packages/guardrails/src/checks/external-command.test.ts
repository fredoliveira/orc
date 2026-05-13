import { emptyArtifact } from '@orc/shared';
import { describe, expect, it } from 'bun:test';
import { externalCommand } from './external-command.js';

const baseInput = (config: Record<string, unknown>) => ({
  composedContext: '',
  taskArtifact: emptyArtifact(),
  laneId: 'lan_00000000000000000000000000000001',
  project: { id: 'prj_00000000000000000000000000000002', disallowed_deps: [] },
  config,
});

describe('external-command', () => {
  it('passes when exit code is 0', async () => {
    const r = await externalCommand(baseInput({ command: 'echo hello' }));
    expect(r.result).toBe('pass');
    expect(r.details).toContain('Exit code 0');
    expect(r.details).toContain('hello');
  });

  it('fails on non-zero exit', async () => {
    const r = await externalCommand(baseInput({ command: 'false' }));
    expect(r.result).toBe('fail');
    expect(r.details).toMatch(/Exit code 1/);
  });

  it('fails on timeout', async () => {
    const r = await externalCommand(
      baseInput({ command: 'sleep 5', timeout_ms: 200 }),
    );
    expect(r.result).toBe('fail');
    expect(r.details).toMatch(/timed out/);
  }, 10_000);

  it('rejects misconfiguration with a helpful message', async () => {
    const r = await externalCommand(baseInput({}));
    expect(r.result).toBe('fail');
    expect(r.details).toMatch(/misconfigured/);
  });

  it('captures stderr alongside stdout', async () => {
    const r = await externalCommand(
      baseInput({ command: 'echo on-stdout; echo on-stderr >&2; exit 1' }),
    );
    expect(r.result).toBe('fail');
    expect(r.details).toContain('on-stdout');
    expect(r.details).toContain('on-stderr');
  });
});
