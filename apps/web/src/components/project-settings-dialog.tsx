import { useEffect, useState } from 'react';
import type { Project } from '../lib/api.js';
import { useUpdateProject } from '../lib/queries.js';
import { Button } from './ui/button.js';
import { Dialog } from './ui/dialog.js';

export interface ProjectSettingsDialogProps {
  project: Project | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const ProjectSettingsDialog = ({ project, open, onOpenChange }: ProjectSettingsDialogProps) => {
  const [name, setName] = useState('');
  const [context, setContext] = useState('');
  const [disallowedDeps, setDisallowedDeps] = useState('');
  const update = useUpdateProject(project?.id ?? null);

  useEffect(() => {
    if (!project) return;
    setName(project.name);
    setContext(project.context);
    setDisallowedDeps(project.disallowed_deps.join('\n'));
  }, [project]);

  if (!project) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const deps = disallowedDeps
      .split('\n')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    await update.mutateAsync({
      id: project.id,
      name: name.trim(),
      context,
      disallowed_deps: deps,
    });
    onOpenChange(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Project settings"
      description="Project context flows into the composed context every task inherits. Disallowed_deps gates the no-disallowed-deps check."
      className="max-w-2xl"
    >
      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="text-xs font-medium uppercase tracking-wider text-[var(--color-muted)]">
            Name
          </span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1.5 block w-full rounded-md border border-[var(--color-border)] bg-[var(--color-canvas)] px-2.5 py-1.5 text-sm outline-none focus:border-[var(--color-accent)]"
          />
        </label>
        <label className="block">
          <div className="flex items-end justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-[var(--color-muted)]">
              Context
            </span>
            <span className="text-[10px] tabular-nums text-[var(--color-muted)]">
              {context.length} chars · ~{Math.ceil(context.length / 4)} tokens
            </span>
          </div>
          <textarea
            value={context}
            onChange={(e) => setContext(e.target.value)}
            rows={10}
            placeholder="What the project is, who it's for, anything an agent should know. Security policies live on lanes, not here."
            className="mt-1.5 block w-full resize-none rounded-md border border-[var(--color-border)] bg-[var(--color-canvas)] px-2.5 py-1.5 font-mono text-xs outline-none focus:border-[var(--color-accent)]"
          />
        </label>
        <label className="block">
          <span className="text-xs font-medium uppercase tracking-wider text-[var(--color-muted)]">
            Disallowed dependencies
          </span>
          <textarea
            value={disallowedDeps}
            onChange={(e) => setDisallowedDeps(e.target.value)}
            rows={5}
            placeholder="One per line, e.g. libfoo@1.2.3 or gpl-3.0"
            className="mt-1.5 block w-full resize-none rounded-md border border-[var(--color-border)] bg-[var(--color-canvas)] px-2.5 py-1.5 font-mono text-xs outline-none focus:border-[var(--color-accent)]"
          />
          <span className="mt-1 block text-[10px] text-[var(--color-muted)]">
            Exact match — pin a version to block one release, omit the version to block all.
          </span>
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={update.isPending}>
            {update.isPending ? 'Saving…' : 'Save'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
};
