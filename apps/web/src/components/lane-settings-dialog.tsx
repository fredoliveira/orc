import { useEffect, useState } from 'react';
import type { CheckSpec, Lane, Skill } from '../lib/api.js';
import { useSkills, useUpdateLane } from '../lib/queries.js';
import { CriteriaEditor } from './criteria-editor.js';
import { Button } from './ui/button.js';
import { Dialog } from './ui/dialog.js';

export interface LaneSettingsDialogProps {
  projectId: string;
  lane: Lane | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const LaneSettingsDialog = ({ projectId, lane, open, onOpenChange }: LaneSettingsDialogProps) => {
  const [purpose, setPurpose] = useState('');
  const [entry, setEntry] = useState<CheckSpec[]>([]);
  const [exit, setExit] = useState<CheckSpec[]>([]);
  const [skillRefs, setSkillRefs] = useState<string[]>([]);
  const [tools, setTools] = useState('');
  const skillsQ = useSkills();
  const update = useUpdateLane(projectId);

  useEffect(() => {
    if (!lane) return;
    setPurpose(lane.purpose);
    setEntry([...lane.entry_criteria]);
    setExit([...lane.exit_criteria]);
    setSkillRefs([...lane.skill_refs]);
    setTools(lane.tools.join(', '));
  }, [lane]);

  if (!lane) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const toolList = tools
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    await update.mutateAsync({
      laneId: lane.id,
      purpose,
      entry_criteria: entry,
      exit_criteria: exit,
      skill_refs: skillRefs,
      tools: toolList,
    });
    onOpenChange(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={`Lane: ${lane.name}`}
      description={`Position ${lane.order} in the lifecycle. Skills, tools, and criteria configured here flow into every task while it lives in this lane.`}
      className="max-w-3xl"
    >
      <form onSubmit={submit} className="space-y-5 max-h-[70vh] overflow-y-auto pr-1">
        <label className="block">
          <span className="text-xs font-medium uppercase tracking-wider text-[var(--color-muted)]">
            Purpose
          </span>
          <textarea
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            rows={3}
            placeholder="What this lane is for"
            className="mt-1.5 block w-full resize-none rounded-md border border-[var(--color-border)] bg-[var(--color-canvas)] px-2.5 py-1.5 text-sm outline-none focus:border-[var(--color-accent)]"
          />
        </label>

        <div className="grid grid-cols-2 gap-4">
          <CriteriaEditor label="Entry criteria" value={entry} onChange={setEntry} />
          <CriteriaEditor label="Exit criteria" value={exit} onChange={setExit} />
        </div>

        <div>
          <span className="text-xs font-medium uppercase tracking-wider text-[var(--color-muted)]">
            Skills
          </span>
          {skillsQ.data?.skills.length === 0 ? (
            <div className="mt-1.5 rounded-md border border-dashed border-[var(--color-border)] px-3 py-3 text-center text-[10px] uppercase tracking-wider text-[var(--color-muted)]">
              No skills exist yet. Create one in the Skills panel.
            </div>
          ) : (
            <ul className="mt-1.5 space-y-1.5">
              {(skillsQ.data?.skills ?? []).map((s: Skill) => {
                const checked = skillRefs.includes(s.id);
                return (
                  <li key={s.id}>
                    <label className="flex cursor-pointer items-start gap-2 rounded-md border border-[var(--color-border)] bg-[var(--color-canvas)] px-2.5 py-1.5 hover:bg-[var(--color-surface-2)]">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSkillRefs(
                            checked
                              ? skillRefs.filter((id) => id !== s.id)
                              : [...skillRefs, s.id],
                          )
                        }
                        className="mt-0.5 accent-[var(--color-accent)]"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium">{s.name}</div>
                        <div className="line-clamp-1 text-[10px] text-[var(--color-muted)]">
                          {s.content || '(no content)'}
                        </div>
                      </div>
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <label className="block">
          <span className="text-xs font-medium uppercase tracking-wider text-[var(--color-muted)]">
            Tools (whitelist)
          </span>
          <input
            value={tools}
            onChange={(e) => setTools(e.target.value)}
            placeholder="bash, read_file, write_file"
            className="mt-1.5 block w-full rounded-md border border-[var(--color-border)] bg-[var(--color-canvas)] px-2.5 py-1.5 font-mono text-xs outline-none focus:border-[var(--color-accent)]"
          />
          <span className="mt-1 block text-[10px] text-[var(--color-muted)]">
            Comma-separated. These are the bare capability identifiers Orc passes to the agent runtime.
          </span>
        </label>

        <div className="flex justify-end gap-2 border-t border-[var(--color-border)] pt-3">
          <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" disabled={update.isPending}>
            {update.isPending ? 'Saving…' : 'Save lane'}
          </Button>
        </div>
      </form>
    </Dialog>
  );
};
