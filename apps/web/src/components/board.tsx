import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { Settings } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Lane, Task } from '../lib/api.js';
import { cn } from '../lib/cn.js';
import { useCreateTask, useProject, useProjectTasks, useTransition } from '../lib/queries.js';
import { Button } from './ui/button.js';
import { Dialog } from './ui/dialog.js';
import { TaskCard } from './task-card.js';

export interface BoardProps {
  projectId: string;
  onOpenTask: (id: string) => void;
  onOpenLaneSettings: (laneId: string) => void;
}

export const Board = ({ projectId, onOpenTask, onOpenLaneSettings }: BoardProps) => {
  const projectQ = useProject(projectId);
  const tasksQ = useProjectTasks(projectId);
  const transition = useTransition(projectId);
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  const tasks = tasksQ.data?.tasks ?? [];
  const tasksByLane = useMemo(() => {
    const map = new Map<string, Task[]>();
    for (const t of tasks) {
      const arr = map.get(t.current_lane_id) ?? [];
      arr.push(t);
      map.set(t.current_lane_id, arr);
    }
    return map;
  }, [tasks]);

  const activeTask = activeTaskId ? tasks.find((t) => t.id === activeTaskId) ?? null : null;
  const lanes = projectQ.data?.lanes ?? [];
  const activeLane = activeTask ? lanes.find((l) => l.id === activeTask.current_lane_id) ?? null : null;

  const onDragStart = (e: DragStartEvent) => {
    setActiveTaskId(String(e.active.id));
    setLastError(null);
  };

  const onDragEnd = async (e: DragEndEvent) => {
    const taskId = String(e.active.id);
    setActiveTaskId(null);
    const overId = e.over?.id ? String(e.over.id) : null;
    if (!overId) return;

    const task = tasks.find((t) => t.id === taskId);
    if (!task) return;
    const source = lanes.find((l) => l.id === task.current_lane_id);
    const target = lanes.find((l) => l.id === overId);
    if (!source || !target) return;
    if (target.id === source.id) return;
    if (target.order !== source.order + 1) {
      setLastError(
        `Only forward-by-one moves are allowed (v1). ${source.name} → ${target.name} is not adjacent.`,
      );
      return;
    }
    try {
      const result = await transition.mutateAsync({ taskId, toLaneId: target.id });
      if (result.blocked) {
        const failed = result.ran_checks.filter((c) => c.result === 'fail');
        setLastError(
          `${task.title}: blocked by ${failed.map((c) => c.guardrail).join(', ')}.`,
        );
      }
    } catch (err) {
      setLastError(err instanceof Error ? err.message : String(err));
    }
  };

  if (!projectQ.data) {
    return <div className="p-6 text-sm text-[var(--color-muted)]">Loading…</div>;
  }

  return (
    <div className="flex h-full flex-col">
      <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd}>
        <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto p-4">
          {lanes.map((lane) => (
            <LaneColumn
              key={lane.id}
              lane={lane}
              tasks={tasksByLane.get(lane.id) ?? []}
              onOpenTask={onOpenTask}
              isBacklog={lane.order === 0}
              onAddTask={() => setNewTaskOpen(true)}
              onOpenSettings={() => onOpenLaneSettings(lane.id)}
              dropEligible={
                activeLane !== null && lane.id !== activeLane.id && lane.order === activeLane.order + 1
              }
              dropIneligible={
                activeLane !== null && lane.id !== activeLane.id && lane.order !== activeLane.order + 1
              }
            />
          ))}
        </div>
        <DragOverlay dropAnimation={null}>
          {activeTask ? (
            <div className="w-72 cursor-grabbing opacity-95">
              <TaskCard task={activeTask} />
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {lastError && (
        <div className="border-t border-[var(--color-border)] bg-[var(--color-surface)] px-4 py-2 text-xs text-red-300">
          <div className="flex items-center justify-between gap-3">
            <span className="line-clamp-1">{lastError}</span>
            <button
              onClick={() => setLastError(null)}
              className="shrink-0 rounded px-2 py-0.5 text-[var(--color-muted)] hover:bg-[var(--color-surface-2)] hover:text-[var(--color-text)]"
            >
              dismiss
            </button>
          </div>
        </div>
      )}

      <CreateTaskDialog projectId={projectId} open={newTaskOpen} onOpenChange={setNewTaskOpen} />
    </div>
  );
};

interface LaneColumnProps {
  lane: Lane;
  tasks: ReadonlyArray<Task>;
  onOpenTask: (id: string) => void;
  isBacklog: boolean;
  onAddTask: () => void;
  onOpenSettings: () => void;
  dropEligible: boolean;
  dropIneligible: boolean;
}

const LaneColumn = ({
  lane,
  tasks,
  onOpenTask,
  isBacklog,
  onAddTask,
  onOpenSettings,
  dropEligible,
  dropIneligible,
}: LaneColumnProps) => {
  const { setNodeRef, isOver } = useDroppable({ id: lane.id });

  return (
    <div
      ref={setNodeRef}
      className={cn(
        'flex h-full w-72 shrink-0 flex-col rounded-lg border bg-[var(--color-surface)] transition-colors',
        'border-[var(--color-border)]',
        dropEligible && 'border-[var(--color-accent)] bg-[color-mix(in_oklch,var(--color-accent)_8%,var(--color-surface))]',
        dropEligible && isOver && 'bg-[color-mix(in_oklch,var(--color-accent)_16%,var(--color-surface))]',
        dropIneligible && 'opacity-50',
      )}
    >
      <div className="flex items-center justify-between px-3 py-2.5">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">
            {lane.name}
          </span>
          <span className="rounded-full bg-[var(--color-surface-2)] px-1.5 text-[10px] tabular-nums text-[var(--color-muted)]">
            {tasks.length}
          </span>
        </div>
        <div className="flex items-center gap-0.5">
          {isBacklog && (
            <button
              onClick={onAddTask}
              aria-label="Add task"
              className="rounded-md p-1 text-[var(--color-muted)] hover:bg-[var(--color-surface-2)] hover:text-[var(--color-text)]"
            >
              <span className="text-base leading-none">+</span>
            </button>
          )}
          <button
            onClick={onOpenSettings}
            aria-label="Lane settings"
            className="rounded-md p-1 text-[var(--color-muted)] hover:bg-[var(--color-surface-2)] hover:text-[var(--color-text)]"
          >
            <Settings className="h-3 w-3" />
          </button>
        </div>
      </div>
      <div className="flex-1 space-y-2 overflow-y-auto px-2 pb-2">
        {tasks.map((t) => (
          <DraggableCard key={t.id} task={t} onOpen={() => onOpenTask(t.id)} />
        ))}
        {tasks.length === 0 && (
          <div className="rounded-md border border-dashed border-[var(--color-border)] px-3 py-6 text-center text-[10px] uppercase tracking-wider text-[var(--color-muted)]">
            Empty
          </div>
        )}
      </div>
    </div>
  );
};

const DraggableCard = ({ task, onOpen }: { task: Task; onOpen: () => void }) => {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: task.id });

  return (
    <div
      ref={setNodeRef}
      style={transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined}
      className={cn(isDragging && 'opacity-30')}
      {...listeners}
      {...attributes}
    >
      <TaskCard task={task} onClick={onOpen} />
    </div>
  );
};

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
