import { AlertCircle, GitCommit } from 'lucide-react';
import type { Task } from '../lib/api.js';
import { Badge } from './ui/badge.js';

export interface TaskCardProps {
  task: Task;
  onClick?: () => void;
}

export const TaskCard = ({ task, onClick }: TaskCardProps) => {
  const attempts = task.artifact.implementations.length;
  const lastFailedCheck = [...task.artifact.checks].reverse().find((c) => c.result === 'fail');
  const lastTransition = task.artifact.transitions[task.artifact.transitions.length - 1];
  const wasBlocked = lastTransition?.blocked_by && lastTransition.blocked_by.length > 0;

  return (
    <button
      onClick={onClick}
      className="group block w-full rounded-md border border-[var(--color-border)] bg-[var(--color-canvas)] p-2.5 text-left transition-colors hover:bg-[var(--color-surface-2)]"
    >
      <div className="text-sm font-medium leading-tight">{task.title}</div>
      {task.description && (
        <div className="mt-1 line-clamp-2 text-xs text-[var(--color-muted)]">{task.description}</div>
      )}
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          {task.status === 'blocked' ? (
            <Badge tone="blocked">
              <AlertCircle className="h-2.5 w-2.5" /> Blocked
            </Badge>
          ) : (
            <Badge tone="active">Active</Badge>
          )}
          {attempts > 0 && (
            <span className="inline-flex items-center gap-1 text-[10px] tabular-nums text-[var(--color-muted)]">
              <GitCommit className="h-3 w-3" />
              {attempts}
            </span>
          )}
        </div>
        {wasBlocked && task.status === 'blocked' && lastFailedCheck && (
          <span
            className="truncate text-[10px] text-red-300"
            title={lastFailedCheck.details}
          >
            {lastFailedCheck.guardrail}
          </span>
        )}
      </div>
    </button>
  );
};
