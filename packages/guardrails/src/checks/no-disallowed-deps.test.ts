import { emptyArtifact } from '@orc/shared';
import { describe, expect, it } from 'bun:test';
import { noDisallowedDeps } from './no-disallowed-deps.js';

const baseInput = (disallowed: string[]) => ({
  composedContext: '',
  taskArtifact: emptyArtifact(),
  laneId: 'lan_00000000000000000000000000000001',
  project: { id: 'prj_00000000000000000000000000000002', disallowed_deps: disallowed },
});

const submit = (deps_added?: string[]) => ({
  attempt: 1,
  submitted_at: '2026-05-12T14:00:00.000Z',
  diff_ref: 'gh:org/repo@abc',
  summary: 's',
  files_touched: [],
  ...(deps_added !== undefined ? { deps_added } : {}),
});

describe('no-disallowed-deps', () => {
  it('fails when deps_added is missing on the latest attempt', async () => {
    const input = baseInput(['libfoo@1.2.3']);
    input.taskArtifact.implementations.push(submit());
    const r = await noDisallowedDeps(input);
    expect(r.result).toBe('fail');
    expect(r.details).toMatch(/deps_added/);
  });

  it('passes when the project has nothing on the list', async () => {
    const input = baseInput([]);
    input.taskArtifact.implementations.push(submit(['anything@1.0.0']));
    const r = await noDisallowedDeps(input);
    expect(r.result).toBe('pass');
    expect(r.details).toMatch(/no disallowed_deps configured/);
  });

  it('passes when none of the added deps match', async () => {
    const input = baseInput(['libfoo@1.2.3', 'libbar@2.0.0']);
    input.taskArtifact.implementations.push(submit(['libbaz@1.0.0', 'libqux@2.0.0']));
    const r = await noDisallowedDeps(input);
    expect(r.result).toBe('pass');
  });

  it('fails on an exact match', async () => {
    const input = baseInput(['libfoo@1.2.3']);
    input.taskArtifact.implementations.push(submit(['libfoo@1.2.3', 'libbar@2.0.0']));
    const r = await noDisallowedDeps(input);
    expect(r.result).toBe('fail');
    expect(r.details).toContain('libfoo@1.2.3');
  });

  it('treats different versions as distinct entries', async () => {
    const input = baseInput(['libfoo@1.2.3']);
    input.taskArtifact.implementations.push(submit(['libfoo@1.2.4']));
    const r = await noDisallowedDeps(input);
    expect(r.result).toBe('pass');
  });
});
