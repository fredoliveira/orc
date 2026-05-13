import { emptyArtifact } from '@orc/shared';
import { describe, expect, it } from 'bun:test';
import { summaryPresent } from './summary-present.js';

const LANE_ID = 'lan_00000000000000000000000000000001';

const baseInput = () => ({
  composedContext: '',
  taskArtifact: emptyArtifact(),
  laneId: LANE_ID,
  project: { id: 'prj_00000000000000000000000000000002', disallowed_deps: [] },
});

const submit = (summary: string, attempt = 1) => ({
  attempt,
  submitted_at: '2026-05-12T14:00:00.000Z',
  diff_ref: 'gh:org/repo@abc',
  summary,
  files_touched: [],
});

describe('summary-present', () => {
  it('fails when no implementation attempts exist', async () => {
    const r = await summaryPresent(baseInput());
    expect(r.result).toBe('fail');
    expect(r.details).toMatch(/no implementation/i);
  });

  it('fails on an empty summary', async () => {
    const input = baseInput();
    input.taskArtifact.implementations.push(submit('   '));
    const r = await summaryPresent(input);
    expect(r.result).toBe('fail');
    expect(r.details).toMatch(/empty summary/i);
  });

  it('passes on a non-empty summary and reports length', async () => {
    const input = baseInput();
    input.taskArtifact.implementations.push(submit('Added RBAC middleware.'));
    const r = await summaryPresent(input);
    expect(r.result).toBe('pass');
    expect(r.details).toContain('22 chars');
  });

  it('reads the latest attempt only', async () => {
    const input = baseInput();
    input.taskArtifact.implementations.push(submit('first', 1));
    input.taskArtifact.implementations.push(submit('', 2));
    const r = await summaryPresent(input);
    expect(r.result).toBe('fail');
    expect(r.details).toContain('Attempt 2');
  });
});
