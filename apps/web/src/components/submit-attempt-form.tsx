import { useState } from 'react';
import type { Lane, Task } from '../lib/api.js';
import { useSubmitImplementation, useTransition } from '../lib/queries.js';
import { Button } from './ui/button.js';

type TestState = 'none' | 'passed' | 'failed';

export interface SubmitAttemptFormProps {
  task: Task;
  projectLanes: ReadonlyArray<Lane>;
}

export const SubmitAttemptForm = ({ task, projectLanes }: SubmitAttemptFormProps) => {
  const [diffRef, setDiffRef] = useState('');
  const [summary, setSummary] = useState('');
  const [filesTouched, setFilesTouched] = useState('');
  const [diffContent, setDiffContent] = useState('');
  const [depsAdded, setDepsAdded] = useState('');
  const [tests, setTests] = useState<TestState>('none');
  const [testsOutput, setTestsOutput] = useState('');
  const [lastOutcome, setLastOutcome] = useState<string | null>(null);

  const submit = useSubmitImplementation(task.project_id);
  const transition = useTransition(task.project_id);

  const sortedLanes = [...projectLanes].sort((a, b) => a.order - b.order);
  const currentLane = sortedLanes.find((l) => l.id === task.current_lane_id);
  const nextLane = currentLane
    ? sortedLanes.find((l) => l.order === currentLane.order + 1) ?? null
    : null;

  const canSubmit = diffRef.trim().length > 0 && !submit.isPending && !transition.isPending;

  const parseList = (s: string): string[] =>
    s
      .split(/[\n,]/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);

  const buildPayload = () => ({
    taskId: task.id,
    diff_ref: diffRef.trim(),
    summary,
    ...(filesTouched.trim() ? { files_touched: parseList(filesTouched) } : {}),
    ...(diffContent.trim() ? { diff_content: diffContent } : {}),
    ...(depsAdded.trim() ? { deps_added: parseList(depsAdded) } : {}),
    ...(tests !== 'none'
      ? {
          tests: {
            passed: tests === 'passed',
            ...(testsOutput.trim() ? { output: testsOutput } : {}),
          },
        }
      : {}),
  });

  const reset = () => {
    setDiffRef('');
    setSummary('');
    setFilesTouched('');
    setDiffContent('');
    setDepsAdded('');
    setTests('none');
    setTestsOutput('');
  };

  const onSubmitOnly = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setLastOutcome(null);
    try {
      const updated = await submit.mutateAsync(buildPayload());
      const attempt = updated.artifact.implementations.at(-1)?.attempt ?? '?';
      setLastOutcome(`submitted attempt ${attempt} · status now ${updated.status}`);
      reset();
    } catch (err) {
      setLastOutcome(err instanceof Error ? err.message : String(err));
    }
  };

  const onSubmitAndAdvance = async () => {
    if (!canSubmit || !nextLane) return;
    setLastOutcome(null);
    try {
      const updated = await submit.mutateAsync(buildPayload());
      const result = await transition.mutateAsync({ taskId: task.id, toLaneId: nextLane.id });
      const attempt = updated.artifact.implementations.at(-1)?.attempt ?? '?';
      const lane = sortedLanes.find((l) => l.id === result.task.current_lane_id)?.name ?? '?';
      if (result.blocked) {
        const failed = result.ran_checks.filter((c) => c.result === 'fail').map((c) => c.guardrail);
        setLastOutcome(
          `submitted attempt ${attempt} · transition BLOCKED — ${failed.join(', ')} (task stays in ${lane})`,
        );
      } else {
        setLastOutcome(`submitted attempt ${attempt} · advanced to ${lane}`);
        reset();
      }
    } catch (err) {
      setLastOutcome(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <form onSubmit={onSubmitOnly} className="space-y-4 p-5 text-sm">
      <Field label="Diff ref *" hint="how to point at this change — e.g. gh:org/repo@a1b2c3d">
        <input
          value={diffRef}
          onChange={(e) => setDiffRef(e.target.value)}
          placeholder="gh:org/repo@<sha>"
          className="block w-full rounded-md border border-[var(--color-border)] bg-[var(--color-canvas)] px-2.5 py-1.5 text-sm font-mono text-xs outline-none focus:border-[var(--color-accent)]"
        />
      </Field>

      <Field
        label="Summary *"
        hint="what changed, why, and impact — summary-completeness reads this against the lane's required sections"
      >
        <textarea
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          rows={6}
          placeholder="WHAT: ...&#10;WHY: ...&#10;IMPACT: ..."
          className="block w-full resize-none rounded-md border border-[var(--color-border)] bg-[var(--color-canvas)] px-2.5 py-1.5 text-sm outline-none focus:border-[var(--color-accent)]"
        />
      </Field>

      <details className="rounded-md border border-[var(--color-border)] bg-[var(--color-surface)]/40">
        <summary className="cursor-pointer px-3 py-2 text-xs font-medium uppercase tracking-wider text-[var(--color-muted)] hover:text-[var(--color-text)]">
          More fields (evidence for the other checks)
        </summary>
        <div className="space-y-3 p-3">
          <Field label="Files touched" hint="one per line, or comma-separated">
            <textarea
              value={filesTouched}
              onChange={(e) => setFilesTouched(e.target.value)}
              rows={3}
              placeholder="app/middleware/rbac.ts&#10;db/migrations/0007_role.sql"
              className="block w-full resize-none rounded-md border border-[var(--color-border)] bg-[var(--color-canvas)] px-2.5 py-1.5 font-mono text-xs outline-none focus:border-[var(--color-accent)]"
            />
          </Field>
          <Field label="Diff content" hint="unified diff — no-secrets-in-diff reads this">
            <textarea
              value={diffContent}
              onChange={(e) => setDiffContent(e.target.value)}
              rows={6}
              placeholder="--- a/foo.ts&#10;+++ b/foo.ts&#10;@@ ..."
              className="block w-full resize-none rounded-md border border-[var(--color-border)] bg-[var(--color-canvas)] px-2.5 py-1.5 font-mono text-xs outline-none focus:border-[var(--color-accent)]"
            />
          </Field>
          <Field
            label="Deps added"
            hint="exact identifiers, one per line or comma-separated — no-disallowed-deps reads this"
          >
            <textarea
              value={depsAdded}
              onChange={(e) => setDepsAdded(e.target.value)}
              rows={2}
              placeholder="libfoo@1.2.3&#10;libbar@2.0.0"
              className="block w-full resize-none rounded-md border border-[var(--color-border)] bg-[var(--color-canvas)] px-2.5 py-1.5 font-mono text-xs outline-none focus:border-[var(--color-accent)]"
            />
          </Field>
          <div>
            <div className="mb-1.5 text-xs font-medium uppercase tracking-wider text-[var(--color-muted)]">
              Tests
            </div>
            <div className="flex gap-3 text-xs">
              {(['none', 'passed', 'failed'] as TestState[]).map((s) => (
                <label key={s} className="flex cursor-pointer items-center gap-1.5">
                  <input
                    type="radio"
                    name="tests"
                    checked={tests === s}
                    onChange={() => setTests(s)}
                    className="accent-[var(--color-accent)]"
                  />
                  <span>{s === 'none' ? 'not run' : s}</span>
                </label>
              ))}
            </div>
            {tests !== 'none' && (
              <textarea
                value={testsOutput}
                onChange={(e) => setTestsOutput(e.target.value)}
                rows={3}
                placeholder="test runner output (optional)"
                className="mt-1.5 block w-full resize-none rounded-md border border-[var(--color-border)] bg-[var(--color-canvas)] px-2.5 py-1.5 font-mono text-xs outline-none focus:border-[var(--color-accent)]"
              />
            )}
          </div>
        </div>
      </details>

      {lastOutcome && (
        <div
          className={
            lastOutcome.includes('BLOCKED') || lastOutcome.includes('error')
              ? 'rounded-md border border-red-500/30 bg-red-500/5 px-3 py-2 text-xs text-red-300'
              : 'rounded-md border border-emerald-500/30 bg-emerald-500/5 px-3 py-2 text-xs text-emerald-300'
          }
        >
          {lastOutcome}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--color-border)] pt-3">
        <Button type="submit" variant="outline" disabled={!canSubmit}>
          {submit.isPending ? 'Submitting…' : 'Submit'}
        </Button>
        {nextLane && (
          <Button
            type="button"
            disabled={!canSubmit}
            onClick={onSubmitAndAdvance}
          >
            {submit.isPending || transition.isPending
              ? 'Working…'
              : `Submit and try → ${nextLane.name}`}
          </Button>
        )}
      </div>
    </form>
  );
};

const Field = ({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) => (
  <label className="block">
    <span className="text-xs font-medium uppercase tracking-wider text-[var(--color-muted)]">
      {label}
    </span>
    {hint && <span className="ml-2 text-[10px] text-[var(--color-muted)]">{hint}</span>}
    <div className="mt-1.5">{children}</div>
  </label>
);
