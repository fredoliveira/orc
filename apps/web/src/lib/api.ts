import type {
  CheckEntry,
  CheckSpec,
  ComposedContext,
  Lane,
  Project,
  Skill,
  Task,
  TransitionEntry,
} from '@orc/shared';

const BASE = '/api';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly body: unknown,
  ) {
    super(message);
  }
}

const request = async <T>(
  path: string,
  init: RequestInit = {},
): Promise<T> => {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'content-type': 'application/json', ...(init.headers ?? {}) },
    ...init,
  });
  const body = res.headers.get('content-type')?.includes('json') ? await res.json() : await res.text();
  if (!res.ok) {
    const message =
      typeof body === 'object' && body && 'message' in body
        ? String((body as { message: unknown }).message)
        : `request to ${path} failed (${res.status})`;
    throw new ApiError(res.status, message, body);
  }
  return body as T;
};

export const api = {
  listProjects: () => request<{ projects: Project[] }>('/projects'),

  getProject: (id: string) => request<{ project: Project; lanes: Lane[] }>(`/projects/${id}`),

  listProjectTasks: (id: string) => request<{ tasks: Task[] }>(`/projects/${id}/tasks`),

  createProject: (input: { name: string; context: string }) =>
    request<{ project: Project; lanes: Lane[] }>('/projects', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  updateProject: (
    id: string,
    patch: { name?: string; context?: string; disallowed_deps?: string[] },
  ) =>
    request<Project>(`/projects/${id}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  updateLane: (
    projectId: string,
    laneId: string,
    patch: {
      name?: string;
      purpose?: string;
      entry_criteria?: CheckSpec[];
      exit_criteria?: CheckSpec[];
      skill_refs?: string[];
      tools?: string[];
    },
  ) =>
    request<Lane>(`/projects/${projectId}/lanes/${laneId}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  listSkills: () => request<{ skills: Skill[] }>('/skills'),

  createSkill: (input: { name: string; content: string }) =>
    request<Skill>('/skills', { method: 'POST', body: JSON.stringify(input) }),

  updateSkill: (id: string, patch: { name?: string; content?: string }) =>
    request<Skill>(`/skills/${id}`, { method: 'PUT', body: JSON.stringify(patch) }),

  deleteSkill: (id: string) =>
    request<null>(`/skills/${id}`, { method: 'DELETE' }),

  getTask: (id: string) =>
    request<{ task: Task; composed_context: ComposedContext }>(`/tasks/${id}`),

  createTask: (input: { project_id: string; title: string; description?: string }) =>
    request<Task>('/tasks', { method: 'POST', body: JSON.stringify(input) }),

  submitImplementation: (
    id: string,
    input: { diff_ref: string; summary: string; files_touched?: string[] },
  ) =>
    request<Task>(`/tasks/${id}/implementations`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  transition: (id: string, to_lane_id: string) =>
    request<{
      task: Task;
      ran_checks: CheckEntry[];
      blocked: boolean;
    }>(`/tasks/${id}/transition`, {
      method: 'POST',
      body: JSON.stringify({ to_lane_id }),
    }),
};

export type { CheckEntry, CheckSpec, ComposedContext, Lane, Project, Skill, Task, TransitionEntry };
