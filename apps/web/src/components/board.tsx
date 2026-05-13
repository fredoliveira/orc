import { useMemo, useState } from 'react';
import type { Lane, Task } from '../lib/api.js';
import { useCreateTask, useProject, useProjectTasks } from '../lib/queries.js';
import { Button } from './ui/button.js';
import { Dialog } from './ui/dialog.js';
import { TaskCard } from './task-card.js';

export interface BoardProps {
  projectId: string;
  onOpenTask: (id: string) => void;
}

export const Board = ({ projectId, onOpenTask }: BoardProps) => {
  const projectQ = useProject(projectId);
  const tasksQ = useProjectTasks(projectId);
  const [newTaskOpen, setNewTaskOpen] = useState(false);

  const tasksByLane = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const t of tasksQ.data?.tasks ?? []) {
      const arr = map.get(t.current_lane_id) ?? [];
      arr.push(t);
      map.set(t.current_lane_id, arr);
    }
    return map;
  }, [tasksQ.data]);

  if (!projectQ.data) {
    return <div className="p-6 text-sm text-[var(--color-muted)]">Loading…</div>;
  }

  return (
    <div className="flex h-full">
      <div className="flex h-full min-w-0 flex-1 gap-3 overflow-x-auto p-4">
        {projectQ.data.lanes.map((lane) => (
          <LaneColumn
            key={lane.id}
            lane={lane}
            tasks={tasksByLane.get(lane.id) ?? []}
            onOpenTask={onOpenTask}
            isBacklog={lane.order === 0}
            onAddTask={() => setNewTaskOpen(true)}
          />
        ))}
      </div>
      <CreateTaskDialog
        projectId={projectId}
        open={newTaskOpen}
        onOpenChange={setNewTaskOpen}
      />
    </div>
  );
};

interface LaneColumnProps {
  lane: Lane;
  tasks: ReadonlyArray<Task>;
  onOpenTask: (id: string) => void;
  isBacklog: boolean;
  onAddTask: () => void;
}

const LaneColumn = ({ lane, tasks, onOpenTask, isBacklog, onAddTask }: LaneColumnProps) => (
  <div className="flex h-full w-72 shrink-0 flex-col rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)]">
    <div className="flex items-center justify-between px-3 py-2.5">
      <div className="flex items-center gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">
          {lane.name}
        </span>
        <span className="rounded-full bg-[var(--color-surface-2)] px-1.5 text-[10px] tabular-nums text-[var(--color-muted)]">
          {tasks.length}
        </span>
      </div>
      {isBacklog && (
        <button
          onClick={onAddTask}
          aria-label="Add task"
          className="rounded-md p-1 text-[var(--color-muted)] hover:bg-[var(--color-surface-2)] hover:text-[var(--color-text)]"
        >
          <span className="text-base leading-none">+</span>
        </button>
      )}
    </div>
    <div className="flex-1 space-y-2 overflow-y-auto px-2 pb-2">
      {tasks.map((t) => (
        <TaskCard key={t.id} task={t} onClick={() => onOpenTask(t.id)} />
      ))}
      {tasks.length === 0 && (
        <div className="rounded-md border border-dashed border-[var(--color-border)] px-3 py-6 text-center text-[10px] uppercase tracking-wider text-[var(--color-muted)]">
          Empty
        </div>
      )}
    </div>
  </div>
);

const CreateTaskDialog = ({
  projectId,
  open,
  onOpenChange,
}: {
  projectId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) => {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const create = useCreateTask(projectId);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await create.mutateAsync({ project_id: projectId, title: title.trim(), description });
    setTitle('');
    setDescription('');
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="New task" description="Lands in Backlog.">
      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="text-xs font-medium uppercase tracking-wider text-[var(--color-muted)]">
            Title
          </span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            autoFocus
            placeholder="e.g. Add RBAC to admin dashboard"
            className="mt-1.5 block w-full rounded-md border border-[var(--color-border)] bg-[var(--color-canvas)] px-2.5 py-1.5 text-sm outline-none focus:border-[var(--color-accent)]"
          />
        </label>
        <label className="block">
          <span className="text-xs font-medium uppercase tracking-wider text-[var(--color-muted)]">
            Description
          </span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={4}
            placeholder="Anything an implementing agent should know that isn't already in project context."
            className="mt-1.5 block w-full resize-none rounded-md border border-[var(--color-border)] bg-[var(--color-canvas)] px-2.5 py-1.5 text-sm outline-none focus:border-[var(--color-accent)]"
          />
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={!title.trim() || create.isPending}>
            {create.isPending ? 'Creating…' : 'Create task'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
};
