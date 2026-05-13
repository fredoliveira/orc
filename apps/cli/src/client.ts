import type {
  CheckEntry,
  ComposedContext,
  Lane,
  Project,
  Skill,
  Task,
  TaskArtifact,
} from '@orc/shared';

const baseUrl = (): string =>
  (process.env.ORC_API_URL ?? 'http://localhost:3001').replace(/\/$/, '');

export class CliApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly body: unknown,
  ) {
    super(message);
  }
}

const request = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
  const res = await fetch(`${baseUrl()}${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      ...(init.headers ?? {}),
    },
  });
  const isJson = res.headers.get('content-type')?.includes('json');
  const body = isJson ? await res.json() : await res.text();
  if (!res.ok) {
    const msg =
      typeof body === 'object' && body && 'message' in body
        ? String((body as { message: unknown }).message)
        : `${init.method ?? 'GET'} ${path} failed (HTTP ${res.status})`;
    throw new CliApiError(res.status, msg, body);
  }
  return body as T;
};

export const client = {
  listProjects: () => request<{ projects: Project[] }>('/projects'),
  getProject: (id: string) => request<{ project: Project; lanes: Lane[] }>(`/projects/${id}`),
  listProjectTasks: (id: string) => request<{ tasks: Task[] }>(`/projects/${id}/tasks`),
  listSkills: () => request<{ skills: Skill[] }>('/skills'),

  getTask: (id: string) =>
    request<{ task: Task; composed_context: ComposedContext }>(`/tasks/${id}`),

  openRun: (taskId: string) =>
    request<{
      run: { id: string; task_id: string; lane_id: string };
      composed_context: ComposedContext;
    }>(`/tasks/${taskId}/runs`, { method: 'POST' }),

  submitImplementation: (
    taskId: string,
    input: {
      diff_ref: string;
      summary: string;
      files_touched?: string[];
      diff_content?: string;
      deps_added?: string[];
      tests?: { passed: boolean; total?: number; failed?: number; output?: string };
    },
  ) =>
    request<Task>(`/tasks/${taskId}/implementations`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  transition: (taskId: string, to_lane_id: string) =>
    request<{
      task: Task;
      ran_checks: CheckEntry[];
      blocked: boolean;
    }>(`/tasks/${taskId}/transition`, {
      method: 'POST',
      body: JSON.stringify({ to_lane_id }),
    }),
};

export type { CheckEntry, ComposedContext, Lane, Project, Task, TaskArtifact };
