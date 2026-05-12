import { randomUUID } from 'node:crypto';
import { z } from 'zod';

const idSuffix = (): string => randomUUID().replace(/-/g, '');

export const PROJECT_ID_PREFIX = 'prj_';
export const LANE_ID_PREFIX = 'lan_';
export const TASK_ID_PREFIX = 'tsk_';
export const SKILL_ID_PREFIX = 'skl_';
export const RUN_ID_PREFIX = 'run_';

const prefixed = (prefix: string) =>
  z
    .string()
    .regex(new RegExp(`^${prefix}[0-9a-f]{32}$`), `must be a ${prefix}-prefixed id`);

export const ProjectId = prefixed(PROJECT_ID_PREFIX);
export const LaneId = prefixed(LANE_ID_PREFIX);
export const TaskId = prefixed(TASK_ID_PREFIX);
export const SkillId = prefixed(SKILL_ID_PREFIX);
export const RunId = prefixed(RUN_ID_PREFIX);

export const newProjectId = (): string => `${PROJECT_ID_PREFIX}${idSuffix()}`;
export const newLaneId = (): string => `${LANE_ID_PREFIX}${idSuffix()}`;
export const newTaskId = (): string => `${TASK_ID_PREFIX}${idSuffix()}`;
export const newSkillId = (): string => `${SKILL_ID_PREFIX}${idSuffix()}`;
export const newRunId = (): string => `${RUN_ID_PREFIX}${idSuffix()}`;
