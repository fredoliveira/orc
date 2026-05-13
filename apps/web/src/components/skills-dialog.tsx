import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Skill } from '../lib/api.js';
import { useCreateSkill, useDeleteSkill, useSkills, useUpdateSkill } from '../lib/queries.js';
import { cn } from '../lib/cn.js';
import { Button } from './ui/button.js';
import { Sheet } from './ui/sheet.js';

export interface SkillsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const SkillsDialog = ({ open, onOpenChange }: SkillsDialogProps) => {
  const skillsQ = useSkills();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ name: string; content: string }>({ name: '', content: '' });
  const [creating, setCreating] = useState(false);

  const create = useCreateSkill();
  const update = useUpdateSkill();
  const remove = useDeleteSkill();

  const selected = skillsQ.data?.skills.find((s) => s.id === selectedId) ?? null;

  useEffect(() => {
    if (selected) setDraft({ name: selected.name, content: selected.content });
    else if (creating) setDraft({ name: '', content: '' });
  }, [selected, creating]);

  const onSelect = (s: Skill) => {
    setSelectedId(s.id);
    setCreating(false);
  };

  const onSave = async () => {
    if (creating) {
      if (!draft.name.trim()) return;
      const skill = await create.mutateAsync({ name: draft.name.trim(), content: draft.content });
      setCreating(false);
      setSelectedId(skill.id);
    } else if (selected) {
      await update.mutateAsync({ id: selected.id, name: draft.name.trim(), content: draft.content });
    }
  };

  const onDelete = async () => {
    if (!selected) return;
    if (!confirm(`Delete skill "${selected.name}"?`)) return;
    await remove.mutateAsync(selected.id);
    setSelectedId(null);
  };

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title="Skills"
      description="Reusable markdown documents that teach an agent how to do something. Lanes attach skills they want the operating agent to inherit."
    >
      <div className="flex h-full min-h-0">
        <aside className="flex w-60 shrink-0 flex-col border-r border-[var(--color-border)]">
          <button
            onClick={() => {
              setCreating(true);
              setSelectedId(null);
            }}
            className="flex items-center justify-between gap-2 border-b border-[var(--color-border)] px-3 py-2 text-xs font-medium text-[var(--color-muted)] hover:bg-[var(--color-surface-2)] hover:text-[var(--color-text)]"
          >
            <span>New skill</span>
            <Plus className="h-3.5 w-3.5" />
          </button>
          <ul className="flex-1 overflow-y-auto">
            {(skillsQ.data?.skills ?? []).map((s) => (
              <li key={s.id}>
                <button
                  onClick={() => onSelect(s)}
                  className={cn(
                    'block w-full px-3 py-2 text-left text-sm hover:bg-[var(--color-surface-2)]',
                    selectedId === s.id && 'bg-[var(--color-surface-2)] text-[var(--color-accent)]',
                  )}
                >
                  <div className="truncate font-medium">{s.name}</div>
                  <div className="truncate text-[10px] text-[var(--color-muted)]">{s.content || '(empty)'}</div>
                </button>
              </li>
            ))}
            {skillsQ.data?.skills.length === 0 && !creating && (
              <li className="px-3 py-6 text-center text-[10px] uppercase tracking-wider text-[var(--color-muted)]">
                No skills yet
              </li>
            )}
          </ul>
        </aside>

        <div className="flex flex-1 flex-col">
          {selected || creating ? (
            <>
              <div className="flex-1 space-y-3 overflow-y-auto p-5">
                <label className="block">
                  <span className="text-xs font-medium uppercase tracking-wider text-[var(--color-muted)]">
                    Name
                  </span>
                  <input
                    value={draft.name}
                    onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                    placeholder="e.g. how-to-write-safe-RBAC"
                    className="mt-1.5 block w-full rounded-md border border-[var(--color-border)] bg-[var(--color-canvas)] px-2.5 py-1.5 text-sm outline-none focus:border-[var(--color-accent)]"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium uppercase tracking-wider text-[var(--color-muted)]">
                    Content (markdown)
                  </span>
                  <textarea
                    value={draft.content}
                    onChange={(e) => setDraft({ ...draft, content: e.target.value })}
                    rows={20}
                    placeholder="Teach the agent how to do a thing well in the lane that inherits this skill."
                    className="mt-1.5 block w-full resize-none rounded-md border border-[var(--color-border)] bg-[var(--color-canvas)] px-2.5 py-1.5 font-mono text-xs outline-none focus:border-[var(--color-accent)]"
                  />
                </label>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-[var(--color-border)] p-3">
                {selected ? (
                  <button
                    onClick={onDelete}
                    className="flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-red-300 hover:bg-red-500/10"
                  >
                    <Trash2 className="h-3 w-3" />
                    Delete
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => {
                      setCreating(false);
                      setSelectedId(null);
                    }}
                  >
                    Discard
                  </Button>
                  <Button onClick={onSave} disabled={!draft.name.trim() || create.isPending || update.isPending}>
                    {(create.isPending || update.isPending) ? 'Saving…' : creating ? 'Create' : 'Save'}
                  </Button>
                </div>
              </div>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center text-sm text-[var(--color-muted)]">
              Select a skill or create a new one.
            </div>
          )}
        </div>
      </div>
    </Sheet>
  );
};
