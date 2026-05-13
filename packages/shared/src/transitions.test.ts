import { describe, expect, it } from 'bun:test';
import {
  emptyArtifact,
  evaluateTransition,
  type Lane,
  type Task,
} from './index.js';

const PROJECT_ID = 'prj_00000000000000000000000000000001';

const lane = (order: number, name: string): Lane => ({
  id: `lan_0000000000000000000000000000000${order + 1}`,
  project_id: PROJECT_ID,
  name,
  order,
  purpose: '',
  entry_criteria: [],
  exit_criteria: [],
  skill_refs: [],
  tools: [],
});

const LANES: Lane[] = [
  lane(0, 'backlog'),
  lane(1, 'implementation'),
  lane(2, 'review'),
  lane(3, 'done'),
];

const taskIn = (laneId: string, status: 'active' | 'blocked' = 'active'): Task => ({
  id: 'tsk_00000000000000000000000000000004',
  project_id: PROJECT_ID,
  current_lane_id: laneId,
  status,
  title: 't',
  description: '',
  artifact: emptyArtifact(),
  created_at: '2026-05-12T10:00:00.000Z',
  updated_at: '2026-05-12T10:00:00.000Z',
});

describe('evaluateTransition', () => {
  it('accepts adjacent forward moves', () => {
    const d = evaluateTransition(taskIn(LANES[0]!.id), LANES[1]!.id, LANES);
    expect(d.ok).toBe(true);
  });

  it('rejects skipping a lane', () => {
    const d = evaluateTransition(taskIn(LANES[0]!.id), LANES[2]!.id, LANES);
    expect(d.ok).toBe(false);
    if (!d.ok) expect(d.reason).toBe('target-not-adjacent');
  });

  it('rejects backward moves', () => {
    const d = evaluateTransition(taskIn(LANES[2]!.id), LANES[1]!.id, LANES);
    expect(d.ok).toBe(false);
    if (!d.ok) expect(d.reason).toBe('target-not-adjacent');
  });

  it('rejects same-lane moves', () => {
    const d = evaluateTransition(taskIn(LANES[1]!.id), LANES[1]!.id, LANES);
    expect(d.ok).toBe(false);
    if (!d.ok) expect(d.reason).toBe('target-is-source');
  });

  it('rejects unknown target lanes', () => {
    const d = evaluateTransition(
      taskIn(LANES[0]!.id),
      'lan_deadbeefdeadbeefdeadbeefdeadbeef',
      LANES,
    );
    expect(d.ok).toBe(false);
    if (!d.ok) expect(d.reason).toBe('unknown-target-lane');
  });

  it('rejects moves while blocked', () => {
    const d = evaluateTransition(taskIn(LANES[1]!.id, 'blocked'), LANES[2]!.id, LANES);
    expect(d.ok).toBe(false);
    if (!d.ok) expect(d.reason).toBe('task-blocked');
  });

  it('rejects cross-project transitions', () => {
    const foreign: Lane = {
      ...lane(2, 'review'),
      id: 'lan_ffffffffffffffffffffffffffffffff',
      project_id: 'prj_ffffffffffffffffffffffffffffffff',
    };
    const d = evaluateTransition(taskIn(LANES[1]!.id), foreign.id, [...LANES, foreign]);
    expect(d.ok).toBe(false);
    if (!d.ok) expect(d.reason).toBe('wrong-project');
  });
});
