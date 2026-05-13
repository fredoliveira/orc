import * as TabsPrimitive from '@radix-ui/react-tabs';
import { ArrowRight, CheckCircle2, GitCommit, XCircle } from 'lucide-react';
import type { Lane, Task } from '../lib/api.js';
import { useProject, useTask } from '../lib/queries.js';
import { cn } from '../lib/cn.js';
import { SubmitAttemptForm } from './submit-attempt-form.js';
import { Badge } from './ui/badge.js';
import { Sheet } from './ui/sheet.js';

export interface TaskDrawerProps {
  taskId: string | null;
  projectId: string | null;
  onClose: () => void;
}

export const TaskDrawer = ({ taskId, projectId, onClose }: TaskDrawerProps) => {
  const taskQ = useTask(taskId);
  const projectQ = useProject(projectId);
  const lanes = projectQ.data?.lanes ?? [];
  const laneById = new Map(lanes.map((l) => [l.id, l] as const));

  return (
    <Sheet
      open={taskId !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={taskQ.data?.task.title ?? 'Loading…'}
      description={
        taskQ.data
          ? `In ${laneById.get(taskQ.data.task.current_lane_id)?.name ?? '?'} · ${taskQ.data.task.id}`
          : null
      }
    >
      {!taskQ.data ? (
        <div className="p-6 text-sm text-[var(--color-muted)]">Loading…</div>
      ) : (
        <DrawerBody task={taskQ.data.task} lanes={lanes} composed={taskQ.data.composed_context} />
      )}
    </Sheet>
  );
};

interface DrawerBodyProps {
  task: Task;
  lanes: ReadonlyArray<Lane>;
  composed: { text: string; approx_token_count: number; composition_version: number };
}

const DrawerBody = ({ task, lanes, composed }: DrawerBodyProps) => {
  const laneById = new Map(lanes.map((l) => [l.id, l] as const));

  return (
    <TabsPrimitive.Root defaultValue="activity" className="flex h-full flex-col">
      <TabsPrimitive.List className="flex shrink-0 gap-1 border-b border-[var(--color-border)] px-6 pt-2">
        <TabTrigger value="activity">Activity</TabTrigger>
        <TabTrigger value="submit">Submit attempt</TabTrigger>
        <TabTrigger value="composed">Composed context</TabTrigger>
      </TabsPrimitive.List>

      <TabsPrimitive.Content
        value="activity"
        className="flex-1 space-y-6 overflow-y-auto px-6 py-5 text-sm"
      >
        <Section label="Status">
          <div className="flex items-center gap-2">
            {task.status === 'blocked' && <Badge tone="blocked">Blocked</Badge>}
            {task.status === 'ready' && <Badge tone="neutral">Ready</Badge>}
            <span className="text-[var(--color-muted)]">
              in {laneById.get(task.current_lane_id)?.name ?? task.current_lane_id}
            </span>
          </div>
        </Section>

        {task.description && (
          <Section label="Description">
            <p className="whitespace-pre-wrap leading-relaxed text-[var(--color-text)]">
              {task.description}
            </p>
          </Section>
        )}

        <Section label={`Implementations (${task.artifact.implementations.length})`}>
          {task.artifact.implementations.length === 0 ? (
            <Empty>No attempts yet.</Empty>
          ) : (
            <ol className="space-y-2.5">
              {task.artifact.implementations.map((impl) => (
                <li
                  key={impl.attempt}
                  className="rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] p-3"
                >
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <GitCommit className="h-3 w-3 text-[var(--color-muted)]" />
                      <span className="font-medium">Attempt {impl.attempt}</span>
                      <code className="rounded bg-[var(--color-surface-2)] px-1.5 py-0.5 text-[10px] text-[var(--color-muted)]">
                        {impl.diff_ref}
                      </code>
                    </div>
                    <Timestamp value={impl.submitted_at} />
                  </div>
                  {impl.summary.trim().length > 0 ? (
                    <p className="mt-2 whitespace-pre-wrap text-sm">{impl.summary}</p>
                  ) : (
                    <p className="mt-2 text-xs italic text-[var(--color-muted)]">
                      Empty summary
                    </p>
                  )}
                  {impl.files_touched.length > 0 && (
                    <ul className="mt-2 space-y-0.5 text-xs font-mono text-[var(--color-muted)]">
                      {impl.files_touched.map((f) => (
                        <li key={f}>{f}</li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ol>
          )}
        </Section>

        <Section label={`Checks (${task.artifact.checks.length})`}>
          {task.artifact.checks.length === 0 ? (
            <Empty>No checks have run yet.</Empty>
          ) : (
            <ol className="space-y-2">
              {[...task.artifact.checks].reverse().map((c, idx) => (
                <li
                  key={`${c.evaluated_at}-${idx}`}
                  className={cn(
                    'rounded-md border p-3',
                    c.result === 'pass'
                      ? 'border-emerald-500/20 bg-emerald-500/5'
                      : 'border-red-500/20 bg-red-500/5',
                  )}
                >
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      {c.result === 'pass' ? (
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5 text-red-400" />
                      )}
                      <span className="font-medium">{c.guardrail}</span>
                      <span className="text-[var(--color-muted)]">
                        on {laneById.get(c.lane)?.name ?? c.lane}
                      </span>
                    </div>
                    <Timestamp value={c.evaluated_at} />
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{c.details}</p>
                </li>
              ))}
            </ol>
          )}
        </Section>

        <Section label="Transitions">
          {task.artifact.transitions.length === 0 ? (
            <Empty>None yet.</Empty>
          ) : (
            <ol className="space-y-1.5 text-xs">
              {task.artifact.transitions.map((t, idx) => (
                <li key={idx} className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[var(--color-muted)]">
                      {laneById.get(t.from)?.name ?? t.from}
                    </span>
                    <ArrowRight className="h-3 w-3 text-[var(--color-muted)]" />
                    <span className="font-medium">{laneById.get(t.to)?.name ?? t.to}</span>
                    {t.blocked_by && t.blocked_by.length > 0 && (
                      <span className="ml-1 text-red-300">
                        — blocked by {t.blocked_by.join(', ')}
                      </span>
                    )}
                  </div>
                  <Timestamp value={t.at} />
                </li>
              ))}
            </ol>
          )}
        </Section>
      </TabsPrimitive.Content>

      <TabsPrimitive.Content value="submit" className="flex-1 overflow-y-auto">
        <SubmitAttemptForm task={task} projectLanes={lanes} />
      </TabsPrimitive.Content>

      <TabsPrimitive.Content
        value="composed"
        className="flex-1 overflow-y-auto"
      >
        <div className="space-y-3 px-6 py-5">
          <div className="flex items-center justify-between text-xs text-[var(--color-muted)]">
            <span>composition v{composed.composition_version}</span>
            <span>~{composed.approx_token_count.toLocaleString()} tokens</span>
          </div>
          <pre className="overflow-x-auto whitespace-pre-wrap rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] p-4 font-mono text-[11px] leading-relaxed">
            {composed.text}
          </pre>
        </div>
      </TabsPrimitive.Content>
    </TabsPrimitive.Root>
  );
};

const TabTrigger = ({ value, children }: { value: string; children: React.ReactNode }) => (
  <TabsPrimitive.Trigger
    value={value}
    className="rounded-t-md border-b-2 border-transparent px-3 py-2 text-xs font-medium text-[var(--color-muted)] data-[state=active]:border-[var(--color-accent)] data-[state=active]:text-[var(--color-text)]"
  >
    {children}
  </TabsPrimitive.Trigger>
);

const Section = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <section>
    <h3 className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
      {label}
    </h3>
    {children}
  </section>
);

const Empty = ({ children }: { children: React.ReactNode }) => (
  <div className="rounded-md border border-dashed border-[var(--color-border)] px-3 py-4 text-center text-xs italic text-[var(--color-muted)]">
    {children}
  </div>
);

const Timestamp = ({ value }: { value: string }) => {
  const date = new Date(value);
  const text = isNaN(date.getTime()) ? value : date.toLocaleString();
  return <time className="tabular-nums text-[10px] text-[var(--color-muted)]">{text}</time>;
};
