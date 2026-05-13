import { useEffect, useMemo, useState } from 'react';
import { Header } from './components/header.js';
import { CreateProjectDialog } from './components/create-project-dialog.js';
import { Board } from './components/board.js';
import { LaneSettingsDialog } from './components/lane-settings-dialog.js';
import { ProjectSettingsDialog } from './components/project-settings-dialog.js';
import { SkillsDialog } from './components/skills-dialog.js';
import { TaskDrawer } from './components/task-drawer.js';
import { useProject, useProjects } from './lib/queries.js';

export const App = () => {
  const projects = useProjects();
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [projectSettingsOpen, setProjectSettingsOpen] = useState(false);
  const [skillsOpen, setSkillsOpen] = useState(false);
  const [openLaneId, setOpenLaneId] = useState<string | null>(null);
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);

  const projectQ = useProject(selectedProjectId);
  const openLane = useMemo(
    () => projectQ.data?.lanes.find((l) => l.id === openLaneId) ?? null,
    [projectQ.data, openLaneId],
  );

  useEffect(() => {
    if (selectedProjectId) return;
    const first = projects.data?.projects[0]?.id;
    if (first) setSelectedProjectId(first);
  }, [projects.data, selectedProjectId]);

  return (
    <div className="flex h-screen flex-col">
      <Header
        projects={projects.data?.projects ?? []}
        selectedProjectId={selectedProjectId}
        onSelect={setSelectedProjectId}
        onCreate={() => setCreateOpen(true)}
        onOpenSettings={() => setProjectSettingsOpen(true)}
        onOpenSkills={() => setSkillsOpen(true)}
      />
      <main className="flex-1 overflow-hidden">
        {selectedProjectId ? (
          <Board
            projectId={selectedProjectId}
            onOpenTask={setOpenTaskId}
            onOpenLaneSettings={setOpenLaneId}
          />
        ) : (
          <EmptyState onCreate={() => setCreateOpen(true)} />
        )}
      </main>
      <CreateProjectDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={(id) => {
          setSelectedProjectId(id);
          setCreateOpen(false);
        }}
      />
      <ProjectSettingsDialog
        project={projectQ.data?.project ?? null}
        open={projectSettingsOpen}
        onOpenChange={setProjectSettingsOpen}
      />
      <SkillsDialog open={skillsOpen} onOpenChange={setSkillsOpen} />
      {selectedProjectId && (
        <LaneSettingsDialog
          projectId={selectedProjectId}
          lane={openLane}
          open={openLane !== null}
          onOpenChange={(open) => {
            if (!open) setOpenLaneId(null);
          }}
        />
      )}
      <TaskDrawer
        taskId={openTaskId}
        projectId={selectedProjectId}
        onClose={() => setOpenTaskId(null)}
      />
    </div>
  );
};

const EmptyState = ({ onCreate }: { onCreate: () => void }) => (
  <div className="flex h-full flex-col items-center justify-center gap-3 text-[var(--color-muted)]">
    <div className="text-sm">No projects yet.</div>
    <button
      onClick={onCreate}
      className="rounded-md bg-[var(--color-accent)] px-3 py-1.5 text-xs font-medium text-stone-950 hover:brightness-110"
    >
      Create one
    </button>
  </div>
);
