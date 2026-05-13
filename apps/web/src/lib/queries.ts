import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.js';

export const keys = {
  projects: () => ['projects'] as const,
  project: (id: string) => ['projects', id] as const,
  projectTasks: (id: string) => ['projects', id, 'tasks'] as const,
  task: (id: string) => ['tasks', id] as const,
};

export const useProjects = () =>
  useQuery({ queryKey: keys.projects(), queryFn: api.listProjects });

export const useProject = (id: string | null) =>
  useQuery({
    queryKey: id ? keys.project(id) : ['projects', 'none'],
    queryFn: () => api.getProject(id!),
    enabled: !!id,
  });

export const useProjectTasks = (id: string | null) =>
  useQuery({
    queryKey: id ? keys.projectTasks(id) : ['projects', 'none', 'tasks'],
    queryFn: () => api.listProjectTasks(id!),
    enabled: !!id,
    refetchInterval: 4000,
  });

export const useTask = (id: string | null) =>
  useQuery({
    queryKey: id ? keys.task(id) : ['tasks', 'none'],
    queryFn: () => api.getTask(id!),
    enabled: !!id,
  });

export const useCreateProject = () => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.createProject,
    onSuccess: () => qc.invalidateQueries({ queryKey: keys.projects() }),
  });
};

export const useCreateTask = (projectId: string | null) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: api.createTask,
    onSuccess: () => {
      if (projectId) qc.invalidateQueries({ queryKey: keys.projectTasks(projectId) });
    },
  });
};

export const useTransition = (projectId: string | null) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ taskId, toLaneId }: { taskId: string; toLaneId: string }) =>
      api.transition(taskId, toLaneId),
    onSuccess: (_data, vars) => {
      if (projectId) qc.invalidateQueries({ queryKey: keys.projectTasks(projectId) });
      qc.invalidateQueries({ queryKey: keys.task(vars.taskId) });
    },
  });
};

export const useSubmitImplementation = (projectId: string | null) => {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ taskId, ...input }: { taskId: string; diff_ref: string; summary: string }) =>
      api.submitImplementation(taskId, input),
    onSuccess: (_data, vars) => {
      if (projectId) qc.invalidateQueries({ queryKey: keys.projectTasks(projectId) });
      qc.invalidateQueries({ queryKey: keys.task(vars.taskId) });
    },
  });
};
