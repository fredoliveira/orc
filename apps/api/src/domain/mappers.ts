import type { Lane, Project, Skill, Task } from '@orc/shared';
import type { LaneRow, ProjectRow, SkillRow, TaskRow } from '../db/schema.js';

/**
 * Postgres returns timestamptz columns as native Postgres strings
 * (`2026-05-12 23:41:41.779661+01`). Our API contract is ISO-8601,
 * which is also what every Zod `.datetime()` validator expects. These
 * mappers do the conversion at the storage boundary so the rest of
 * the system can assume ISO everywhere.
 */
const iso = (s: string): string => new Date(s).toISOString();

export const toProject = (row: ProjectRow): Project => ({
  ...row,
  created_at: iso(row.created_at),
  updated_at: iso(row.updated_at),
});

export const toSkill = (row: SkillRow): Skill => ({
  ...row,
  created_at: iso(row.created_at),
  updated_at: iso(row.updated_at),
});

export const toLane = (row: LaneRow): Lane => row as Lane;

export const toTask = (row: TaskRow): Task => ({
  ...row,
  created_at: iso(row.created_at),
  updated_at: iso(row.updated_at),
});
