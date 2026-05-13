import { useState } from 'react';
import { useCreateProject } from '../lib/queries.js';
import { Button } from './ui/button.js';
import { Dialog } from './ui/dialog.js';

export interface CreateProjectDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (id: string) => void;
}

export const CreateProjectDialog = ({ open, onOpenChange, onCreated }: CreateProjectDialogProps) => {
  const [name, setName] = useState('');
  const [context, setContext] = useState('');
  const create = useCreateProject();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const result = await create.mutateAsync({ name: name.trim(), context });
    setName('');
    setContext('');
    onCreated(result.project.id);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="New project"
      description="Seeds the default lifecycle: Backlog → Implementation → Review → Done."
    >
      <form onSubmit={submit} className="space-y-4">
        <label className="block">
          <span className="text-xs font-medium uppercase tracking-wider text-[var(--color-muted)]">
            Name
          </span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Admin dashboard"
            autoFocus
            className="mt-1.5 block w-full rounded-md border border-[var(--color-border)] bg-[var(--color-canvas)] px-2.5 py-1.5 text-sm outline-none focus:border-[var(--color-accent)]"
          />
        </label>
        <label className="block">
          <span className="text-xs font-medium uppercase tracking-wider text-[var(--color-muted)]">
            Context
          </span>
          <textarea
            value={context}
            onChange={(e) => setContext(e.target.value)}
            placeholder="A plain-text description of what is being built. The substrate every task inherits."
            rows={5}
            className="mt-1.5 block w-full resize-none rounded-md border border-[var(--color-border)] bg-[var(--color-canvas)] px-2.5 py-1.5 text-sm outline-none focus:border-[var(--color-accent)]"
          />
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={!name.trim() || create.isPending}>
            {create.isPending ? 'Creating…' : 'Create project'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
};
