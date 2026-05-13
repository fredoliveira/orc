/**
 * Orc agent driver — closes the execution loop autonomously.
 *
 * For every task in the workspace that is `ready` (queued in Backlog)
 * or `blocked` (last transition failed), this script:
 *
 *   1. Claims the task by transitioning it to Implementation if needed.
 *   2. Opens a server-side run snapshot (frozen composed context).
 *   3. Hands the context to Claude with sandboxed bash/read/write tools.
 *   4. Lets the model do the work in apps/api/sandbox/helloworld/.
 *   5. Extracts the final assistant message as the implementation summary.
 *   6. Submits the attempt and transitions forward as far as the
 *      lane criteria allow.
 *
 * Run:  ANTHROPIC_API_KEY=... pnpm --filter @orc/agent start
 *
 * The driver speaks to Orc over its HTTP API (ORC_API_URL, default
 * http://localhost:3001). It does not import any server-side code —
 * exactly the boundary the spec frames external agents against.
 */

import Anthropic from '@anthropic-ai/sdk';
import { betaZodTool } from '@anthropic-ai/sdk/helpers/beta/zod';
import type {
  CheckEntry,
  ComposedContext,
  Lane,
  Project,
  Task,
} from '@orc/shared';
import { execFile } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { z } from 'zod';

const execFileAsync = promisify(execFile);

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// apps/agent/src → repo root → apps/api/sandbox/helloworld
const SANDBOX = resolve(__dirname, '../../api/sandbox/helloworld');

const ORC = (process.env.ORC_API_URL ?? 'http://localhost:3001').replace(/\/$/, '');

const log = (...args: unknown[]) => console.log(...args);

/* ---------- thin HTTP client over the Orc API ---------- */

const get = async <T>(path: string): Promise<T> => {
  const res = await fetch(`${ORC}${path}`);
  if (!res.ok) throw new Error(`GET ${path} → ${res.status}: ${await res.text()}`);
  return (await res.json()) as T;
};
const post = async <T>(path: string, body?: unknown): Promise<T> => {
  const res = await fetch(`${ORC}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? null : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`POST ${path} → ${res.status}: ${await res.text()}`);
  return (await res.json()) as T;
};

const orc = {
  listProjects: () => get<{ projects: Project[] }>('/projects'),
  getProject: (id: string) => get<{ project: Project; lanes: Lane[] }>(`/projects/${id}`),
  listProjectTasks: (id: string) => get<{ tasks: Task[] }>(`/projects/${id}/tasks`),
  openRun: (taskId: string) =>
    post<{ run: { id: string }; composed_context: ComposedContext }>(`/tasks/${taskId}/runs`),
  submit: (
    taskId: string,
    body: { diff_ref: string; summary: string; files_touched?: string[] },
  ) => post<Task>(`/tasks/${taskId}/implementations`, body),
  transition: (taskId: string, to_lane_id: string) =>
    post<{ task: Task; ran_checks: CheckEntry[]; blocked: boolean }>(
      `/tasks/${taskId}/transition`,
      { to_lane_id },
    ),
};

/* ---------- sandboxed tools the agent operates with ---------- */

const insideSandbox = (rel: string): string => {
  const full = resolve(SANDBOX, rel);
  if (full !== SANDBOX && !full.startsWith(SANDBOX + sep)) {
    throw new Error(`path escapes the workspace sandbox: ${rel}`);
  }
  return full;
};

const buildTools = (filesTouched: Set<string>) => {
  const bash = betaZodTool({
    name: 'bash',
    description:
      'Run a shell command. The cwd is the workspace sandbox; relative paths resolve against it. Output is combined stdout+stderr, capped to 16KB.',
    inputSchema: z.object({
      command: z.string().describe('a bash one-liner; use && or ; to chain'),
    }),
    run: async ({ command }) => {
      log(`  [bash] ${command}`);
      try {
        const { stdout, stderr } = await execFileAsync('bash', ['-lc', command], {
          cwd: SANDBOX,
          timeout: 30_000,
          maxBuffer: 16 * 1024,
        });
        const out = (stdout || '') + (stderr ? `\n[stderr]\n${stderr}` : '');
        return out || '(no output)';
      } catch (err: unknown) {
        const e = err as { code?: number; stdout?: string; stderr?: string; message?: string };
        return `exit ${e.code ?? '?'}\n${e.stdout ?? ''}\n[stderr]\n${e.stderr ?? e.message ?? ''}`;
      }
    },
  });

  const read = betaZodTool({
    name: 'read_file',
    description: 'Read a file from the workspace.',
    inputSchema: z.object({
      path: z.string().describe('path relative to the workspace root'),
    }),
    run: async ({ path }) => {
      log(`  [read_file] ${path}`);
      try {
        return readFileSync(insideSandbox(path), 'utf8');
      } catch (err) {
        return `error: ${err instanceof Error ? err.message : String(err)}`;
      }
    },
  });

  const write = betaZodTool({
    name: 'write_file',
    description: 'Write a file to the workspace. Creates parent directories. Overwrites.',
    inputSchema: z.object({
      path: z.string().describe('path relative to the workspace root'),
      content: z.string(),
    }),
    run: async ({ path, content }) => {
      log(`  [write_file] ${path}  (${content.length} bytes)`);
      const full = insideSandbox(path);
      mkdirSync(dirname(full), { recursive: true });
      writeFileSync(full, content);
      filesTouched.add(path);
      return `wrote ${content.length} bytes`;
    },
  });

  return [bash, read, write];
};

/* ---------- the per-task agent loop ---------- */

const SYSTEM_PROMPT = `
You are an agent driving a task through Orc, a control plane for AI-native engineering.

You have been handed one task. Below is the full composed context Orc gave you — project description, the lane you are operating in (with its skills, tools, and exit criteria), and the task itself.

Your work happens in the workspace sandbox. Your tools (\`bash\`, \`read_file\`, \`write_file\`) execute against it. Paths are relative to the workspace root.

Two rules:
1. Read the composed context end-to-end before you start. The lane's exit criteria tell you what has to be true for the task to advance — produce evidence that satisfies them.
2. End your turn with a brief implementation summary covering WHAT changed, WHY, and IMPACT. The orchestrator reads your final assistant message and submits it back to Orc as the attempt summary.

Do not invent extra tools. Do not write outside the workspace.
`.trim();

const client = new Anthropic();

const runAgent = async (composed: ComposedContext, filesTouched: Set<string>): Promise<string> => {
  const userPrompt =
    `--- COMPOSED CONTEXT ---\n\n${composed.text}\n\n--- INSTRUCTIONS ---\n\n` +
    `Do the work the task describes. When done, end with a WHAT/WHY/IMPACT summary.`;

  const final = await client.beta.messages.toolRunner({
    model: 'claude-opus-4-7',
    max_tokens: 16_000,
    thinking: { type: 'adaptive' },
    output_config: { effort: 'high' },
    system: SYSTEM_PROMPT,
    tools: buildTools(filesTouched),
    messages: [{ role: 'user', content: userPrompt }],
  });

  const summary = final.content
    .filter((b): b is Extract<typeof b, { type: 'text' }> => b.type === 'text')
    .map((b) => b.text)
    .join('\n\n')
    .trim();

  if (!summary) {
    throw new Error('agent finished but produced no summary text');
  }
  return summary;
};

/* ---------- orchestration: walk a single task as far as it goes ---------- */

const processTask = async (taskId: string): Promise<void> => {
  let task = (await get<{ task: Task; composed_context: unknown }>(`/tasks/${taskId}`)).task;
  const { lanes } = await orc.getProject(task.project_id);
  const sorted = [...lanes].sort((a, b) => a.order - b.order);
  const laneById = new Map(sorted.map((l) => [l.id, l] as const));
  const currentLane = () => laneById.get(task.current_lane_id)!;

  log(`\n=== ${task.title}`);
  log(`    id: ${task.id}  status: ${task.status}  lane: ${currentLane().name}`);

  // Claim if in Backlog (order 0): advance one lane.
  if (currentLane().order === 0) {
    const next = sorted[1]!;
    log(`[claim] ${currentLane().name} → ${next.name}`);
    const r = await orc.transition(task.id, next.id);
    if (r.blocked) {
      log(`[BLOCKED on claim] ${r.ran_checks.filter((c) => c.result === 'fail').map((c) => c.guardrail).join(', ')}`);
      return;
    }
    task = r.task;
  }

  // Open a run snapshot. The frozen context is what the agent operates against.
  const { run, composed_context } = await orc.openRun(task.id);
  log(`[run] ${run.id} · ~${composed_context.approx_token_count} tokens`);

  const filesTouched = new Set<string>();
  const summary = await runAgent(composed_context, filesTouched);

  log(`[submit] attempt — files: ${filesTouched.size ? [...filesTouched].join(', ') : '(none)'}`);
  task = await orc.submit(task.id, {
    diff_ref: `agent:${run.id}`,
    summary,
    ...(filesTouched.size > 0 ? { files_touched: [...filesTouched] } : {}),
  });

  // Walk forward as far as the lane criteria allow.
  while (currentLane().order < sorted.length - 1) {
    const next = sorted[currentLane().order + 1]!;
    log(`[transition] ${currentLane().name} → ${next.name}`);
    const r = await orc.transition(task.id, next.id);
    if (r.blocked) {
      const failed = r.ran_checks.filter((c) => c.result === 'fail');
      log(`[BLOCKED] ${failed.map((c) => `${c.guardrail}: ${c.details.split('\n')[0]}`).join(' · ')}`);
      return;
    }
    task = r.task;
  }
  log(`[done] task is in ${currentLane().name}`);
};

/* ---------- main ---------- */

const main = async () => {
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error('ANTHROPIC_API_KEY is not set.');
    process.exit(1);
  }

  const explicitTaskId = process.argv[2];
  let candidates: Task[] = [];

  if (explicitTaskId) {
    const r = await get<{ task: Task; composed_context: unknown }>(`/tasks/${explicitTaskId}`);
    candidates = [r.task];
  } else {
    const { projects } = await orc.listProjects();
    for (const p of projects) {
      const { tasks } = await orc.listProjectTasks(p.id);
      for (const t of tasks) {
        if (t.status === 'ready' || t.status === 'blocked') candidates.push(t);
      }
    }
  }

  if (candidates.length === 0) {
    log('no ready or blocked tasks — nothing to do.');
    return;
  }

  log(`found ${candidates.length} task(s) to drive.`);
  for (const task of candidates) {
    try {
      await processTask(task.id);
    } catch (err) {
      log(`[error] task ${task.id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
};

main().catch((err) => {
  console.error('agent driver failed:', err);
  process.exit(1);
});
