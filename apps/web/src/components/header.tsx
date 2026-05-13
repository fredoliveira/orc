import { BookOpen, ChevronDown, Plus, Settings, Shield } from 'lucide-react';
import { useState } from 'react';
import type { Project } from '../lib/api.js';
import { cn } from '../lib/cn.js';
import { Button } from './ui/button.js';

export interface HeaderProps {
  projects: ReadonlyArray<Project>;
  selectedProjectId: string | null;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onOpenSettings: () => void;
  onOpenSkills: () => void;
}

export const Header = ({
  projects,
  selectedProjectId,
  onSelect,
  onCreate,
  onOpenSettings,
  onOpenSkills,
}: HeaderProps) => {
  const [pickerOpen, setPickerOpen] = useState(false);
  const selected = projects.find((p) => p.id === selectedProjectId);

  return (
    <header className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--color-border)] px-4">
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-1.5">
          <Shield className="h-4 w-4 text-[var(--color-accent)]" strokeWidth={2.5} />
          <span className="text-sm font-semibold tracking-tight">orc</span>
        </div>
        <div className="h-3.5 w-px bg-[var(--color-border)]" />
        <div className="relative">
          <button
            onClick={() => setPickerOpen((v) => !v)}
            onBlur={() => setTimeout(() => setPickerOpen(false), 150)}
            className="flex items-center gap-1.5 rounded-md px-2 py-1 text-sm hover:bg-[var(--color-surface-2)]"
          >
            <span className="font-medium">{selected?.name ?? 'Select project'}</span>
            <ChevronDown className="h-3.5 w-3.5 text-[var(--color-muted)]" />
          </button>
          {pickerOpen && (
            <div className="absolute left-0 top-full z-30 mt-1 min-w-[220px] rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] py-1 shadow-xl">
              {projects.length === 0 && (
                <div className="px-3 py-2 text-xs text-[var(--color-muted)]">No projects</div>
              )}
              {projects.map((p) => (
                <button
                  key={p.id}
                  onClick={() => {
                    onSelect(p.id);
                    setPickerOpen(false);
                  }}
                  className={cn(
                    'block w-full truncate px-3 py-1.5 text-left text-sm hover:bg-[var(--color-surface-2)]',
                    p.id === selectedProjectId && 'text-[var(--color-accent)]',
                  )}
                >
                  {p.name}
                </button>
              ))}
            </div>
          )}
        </div>
        {selected && (
          <button
            onClick={onOpenSettings}
            aria-label="Project settings"
            className="rounded-md p-1.5 text-[var(--color-muted)] hover:bg-[var(--color-surface-2)] hover:text-[var(--color-text)]"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onOpenSkills}>
          <BookOpen className="h-3.5 w-3.5" />
          <span>Skills</span>
        </Button>
        <Button variant="subtle" size="sm" onClick={onCreate}>
          <Plus className="h-3.5 w-3.5" />
          <span>New project</span>
        </Button>
      </div>
    </header>
  );
};
