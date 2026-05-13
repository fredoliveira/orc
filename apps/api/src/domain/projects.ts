import {
  DEFAULT_LANE_NAMES,
  DEFAULT_LANE_PURPOSES,
  DEFAULT_IMPLEMENTATION_EXIT_CRITERIA,
  type Lane,
  type Project,
  type ProjectCreate,
  type ProjectUpdate,
  newLaneId,
  newProjectId,
} from '@orc/shared';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '../db/client.js';
import { toLane, toProject } from './mappers.js';

/**
 * Create a project plus its default lane set in a single transaction.
 * The default attached criteria are deliberately bare (spec §4.4):
 * only `summary-present` on the Implementation → Review exit, so the
 * loop is exercisable without imposing a quality bar.
 */
export const createProject = async (
  input: ProjectCreate,
): Promise<{ project: Project; lanes: Lane[] }> => {
  const db = getDb();
  const projectId = newProjectId();

  return db.transaction(async (tx) => {
    const [projectRow] = await tx
      .insert(schema.projects)
      .values({
        id: projectId,
        name: input.name,
        context: input.context,
        disallowed_deps: input.disallowed_deps,
      })
      .returning();
    if (!projectRow) throw new Error('failed to insert project');

    const laneRows = await tx
      .insert(schema.lanes)
      .values(
        DEFAULT_LANE_NAMES.map((name, order) => ({
          id: newLaneId(),
          project_id: projectId,
          name,
          order,
          purpose: DEFAULT_LANE_PURPOSES[name],
          entry_criteria: [],
          exit_criteria:
            name === 'implementation' ? [...DEFAULT_IMPLEMENTATION_EXIT_CRITERIA] : [],
          skill_refs: [],
          tools: [],
        })),
      )
      .returning();

    return { project: toProject(projectRow), lanes: laneRows.map(toLane) };
  });
};

export const getProject = async (id: string): Promise<Project | null> => {
  const db = getDb();
  const rows = await db.select().from(schema.projects).where(eq(schema.projects.id, id)).limit(1);
  return rows[0] ? toProject(rows[0]) : null;
};

export const listProjects = async (): Promise<Project[]> => {
  const db = getDb();
  const rows = await db.select().from(schema.projects).orderBy(schema.projects.created_at);
  return rows.map(toProject);
};

export const listLanesForProject = async (projectId: string): Promise<Lane[]> => {
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.lanes)
    .where(eq(schema.lanes.project_id, projectId))
    .orderBy(schema.lanes.order);
  return rows.map(toLane);
};

export const getLane = async (id: string): Promise<Lane | null> => {
  const db = getDb();
  const rows = await db.select().from(schema.lanes).where(eq(schema.lanes.id, id)).limit(1);
  return rows[0] ? toLane(rows[0]) : null;
};

export const updateProject = async (
  id: string,
  patch: ProjectUpdate,
): Promise<Project | null> => {
  const db = getDb();
  const fields: Partial<typeof schema.projects.$inferInsert> = {
    updated_at: new Date().toISOString(),
  };
  if (patch.name !== undefined) fields.name = patch.name;
  if (patch.context !== undefined) fields.context = patch.context;
  if (patch.disallowed_deps !== undefined) fields.disallowed_deps = patch.disallowed_deps;
  const [row] = await db
    .update(schema.projects)
    .set(fields)
    .where(eq(schema.projects.id, id))
    .returning();
  return row ? toProject(row) : null;
};

export type LaneUpdate = Partial<{
  name: string;
  purpose: string;
  entry_criteria: Lane['entry_criteria'];
  exit_criteria: Lane['exit_criteria'];
  skill_refs: string[];
  tools: string[];
}>;

export const updateLane = async (id: string, patch: LaneUpdate): Promise<Lane | null> => {
  const db = getDb();
  const fields: Partial<typeof schema.lanes.$inferInsert> = {};
  if (patch.name !== undefined) fields.name = patch.name;
  if (patch.purpose !== undefined) fields.purpose = patch.purpose;
  if (patch.entry_criteria !== undefined) fields.entry_criteria = [...patch.entry_criteria];
  if (patch.exit_criteria !== undefined) fields.exit_criteria = [...patch.exit_criteria];
  if (patch.skill_refs !== undefined) fields.skill_refs = patch.skill_refs;
  if (patch.tools !== undefined) fields.tools = patch.tools;
  const [row] = await db
    .update(schema.lanes)
    .set(fields)
    .where(eq(schema.lanes.id, id))
    .returning();
  return row ? toLane(row) : null;
};
