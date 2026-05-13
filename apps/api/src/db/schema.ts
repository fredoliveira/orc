import type { CheckSpec, TaskArtifact, TaskStatus } from '@orc/shared';
import { sql } from 'drizzle-orm';
import { integer, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

const timestamps = {
  created_at: timestamp('created_at', { withTimezone: true, mode: 'string' })
    .notNull()
    .default(sql`now()`),
  updated_at: timestamp('updated_at', { withTimezone: true, mode: 'string' })
    .notNull()
    .default(sql`now()`),
};

export const projects = pgTable('projects', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  context: text('context').notNull().default(''),
  disallowed_deps: jsonb('disallowed_deps').$type<string[]>().notNull().default([]),
  ...timestamps,
});

export const skills = pgTable('skills', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  content: text('content').notNull().default(''),
  ...timestamps,
});

export const lanes = pgTable('lanes', {
  id: text('id').primaryKey(),
  project_id: text('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  order: integer('order').notNull(),
  purpose: text('purpose').notNull().default(''),
  entry_criteria: jsonb('entry_criteria').$type<CheckSpec[]>().notNull().default([]),
  exit_criteria: jsonb('exit_criteria').$type<CheckSpec[]>().notNull().default([]),
  skill_refs: jsonb('skill_refs').$type<string[]>().notNull().default([]),
  tools: jsonb('tools').$type<string[]>().notNull().default([]),
});

export const tasks = pgTable('tasks', {
  id: text('id').primaryKey(),
  project_id: text('project_id')
    .notNull()
    .references(() => projects.id, { onDelete: 'cascade' }),
  current_lane_id: text('current_lane_id')
    .notNull()
    .references(() => lanes.id),
  status: text('status').$type<TaskStatus>().notNull().default('active'),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  artifact: jsonb('artifact').$type<TaskArtifact>().notNull(),
  ...timestamps,
});

/**
 * A frozen-context snapshot opened when an agent claims a task. Spec
 * §3 — "context is locked at the start of each agent run." Reads
 * under this id return identical bytes regardless of later edits to
 * the underlying project / lane / skills.
 */
export const runs = pgTable('runs', {
  id: text('id').primaryKey(),
  task_id: text('task_id')
    .notNull()
    .references(() => tasks.id, { onDelete: 'cascade' }),
  lane_id: text('lane_id')
    .notNull()
    .references(() => lanes.id),
  composed_text: text('composed_text').notNull(),
  composition_version: integer('composition_version').notNull(),
  approx_token_count: integer('approx_token_count').notNull(),
  created_at: timestamp('created_at', { withTimezone: true, mode: 'string' })
    .notNull()
    .default(sql`now()`),
});

export type ProjectRow = typeof projects.$inferSelect;
export type LaneRow = typeof lanes.$inferSelect;
export type SkillRow = typeof skills.$inferSelect;
export type TaskRow = typeof tasks.$inferSelect;
export type RunRow = typeof runs.$inferSelect;
