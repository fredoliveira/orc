import { describe, expect, it } from 'bun:test';
import {
  CheckSpec,
  Lane,
  Project,
  Task,
  TaskArtifact,
  emptyArtifact,
  newLaneId,
  newProjectId,
  newSkillId,
  newTaskId,
  normalizeCheckSpec,
} from '../index.js';

const now = '2026-05-12T14:00:00.000Z';

describe('id validators', () => {
  it('accept freshly minted ids', () => {
    expect(() => Project.shape.id.parse(newProjectId())).not.toThrow();
    expect(() => Lane.shape.id.parse(newLaneId())).not.toThrow();
    expect(() => Task.shape.id.parse(newTaskId())).not.toThrow();
  });

  it('reject the wrong prefix', () => {
    const lan = newLaneId();
    expect(() => Project.shape.id.parse(lan)).toThrow();
    expect(() => Task.shape.id.parse(newSkillId())).toThrow();
  });
});

describe('TaskArtifact', () => {
  it('emptyArtifact() round-trips', () => {
    const a = emptyArtifact();
    expect(TaskArtifact.parse(a)).toEqual(a);
  });

  it('rejects unknown artifact_version', () => {
    expect(() => TaskArtifact.parse({ ...emptyArtifact(), artifact_version: 2 })).toThrow();
  });
});

describe('CheckSpec', () => {
  it('accepts a bare name', () => {
    expect(CheckSpec.parse('summary-present')).toBe('summary-present');
    expect(normalizeCheckSpec('summary-present')).toEqual({ guardrail: 'summary-present' });
  });

  it('accepts an object with config', () => {
    const spec = { guardrail: 'external-command', config: { command: 'npm test' } };
    expect(CheckSpec.parse(spec)).toEqual(spec);
    expect(normalizeCheckSpec(spec)).toEqual(spec);
  });
});

describe('full record parse', () => {
  it('round-trips a populated task', () => {
    const projectId = newProjectId();
    const laneId = newLaneId();
    const taskId = newTaskId();
    const task = {
      id: taskId,
      project_id: projectId,
      current_lane_id: laneId,
      status: 'active' as const,
      title: 'Add RBAC to admin dashboard',
      description: 'Restrict admin routes to admin role.',
      artifact: emptyArtifact(),
      created_at: now,
      updated_at: now,
    };
    expect(Task.parse(task)).toEqual(task);
  });
});
