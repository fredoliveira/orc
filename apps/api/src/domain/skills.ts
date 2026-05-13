import { type Skill, newSkillId } from '@orc/shared';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '../db/client.js';
import { toSkill } from './mappers.js';

export interface SkillCreate {
  name: string;
  content: string;
}

export interface SkillUpdate {
  name?: string;
  content?: string;
}

export const createSkill = async (input: SkillCreate): Promise<Skill> => {
  const db = getDb();
  const [row] = await db
    .insert(schema.skills)
    .values({ id: newSkillId(), name: input.name, content: input.content })
    .returning();
  if (!row) throw new Error('failed to insert skill');
  return toSkill(row);
};

export const listSkills = async (): Promise<Skill[]> => {
  const db = getDb();
  const rows = await db.select().from(schema.skills).orderBy(schema.skills.created_at);
  return rows.map(toSkill);
};

export const getSkill = async (id: string): Promise<Skill | null> => {
  const db = getDb();
  const rows = await db.select().from(schema.skills).where(eq(schema.skills.id, id)).limit(1);
  return rows[0] ? toSkill(rows[0]) : null;
};

export const updateSkill = async (id: string, patch: SkillUpdate): Promise<Skill | null> => {
  const db = getDb();
  const fields: Partial<typeof schema.skills.$inferInsert> = {
    updated_at: new Date().toISOString(),
  };
  if (patch.name !== undefined) fields.name = patch.name;
  if (patch.content !== undefined) fields.content = patch.content;
  const [row] = await db.update(schema.skills).set(fields).where(eq(schema.skills.id, id)).returning();
  return row ? toSkill(row) : null;
};

export const deleteSkill = async (id: string): Promise<boolean> => {
  const db = getDb();
  const result = await db.delete(schema.skills).where(eq(schema.skills.id, id)).returning();
  return result.length > 0;
};
