import { z } from 'zod';
import { SkillId } from '../ids.js';

export const Skill = z.object({
  id: SkillId,
  name: z.string().min(1).max(200),
  content: z.string(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
});
export type Skill = z.infer<typeof Skill>;
