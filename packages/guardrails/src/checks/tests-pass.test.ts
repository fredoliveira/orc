import { emptyArtifact, type TestsResult } from '@orc/shared';
import { describe, expect, it } from 'bun:test';
import { testsPass } from './tests-pass.js';

const baseInput = () => ({
  composedContext: '',
  taskArtifact: emptyArtifact(),
  laneId: 'lan_00000000000000000000000000000001',
  project: { id: 'prj_00000000000000000000000000000002', disallowed_deps: [] },
});

const submit = (tests?: TestsResult) => ({
  attempt: 1,
  submitted_at: '2026-05-12T14:00:00.000Z',
  diff_ref: 'gh:org/repo@abc',
  summary: 's',
  files_touched: [],
  ...(tests !== undefined ? { tests } : {}),
});

describe('tests-pass', () => {
  it('fails when no tests field is present', async () => {
    const input = baseInput();
    input.taskArtifact.implementations.push(submit());
    const r = await testsPass(input);
    expect(r.result).toBe('fail');
    expect(r.details).toMatch(/test results/);
  });

  it('passes when tests.passed is true', async () => {
    const input = baseInput();
    input.taskArtifact.implementations.push(submit({ passed: true, total: 147 }));
    const r = await testsPass(input);
    expect(r.result).toBe('pass');
    expect(r.details).toMatch(/147\/147/);
  });

  it('fails when tests.passed is false and includes the output tail', async () => {
    const input = baseInput();
    input.taskArtifact.implementations.push(
      submit({ passed: false, total: 10, failed: 3, output: 'Some vitest output' }),
    );
    const r = await testsPass(input);
    expect(r.result).toBe('fail');
    expect(r.details).toMatch(/3\/10 failed/);
    expect(r.details).toContain('Some vitest output');
  });
});
