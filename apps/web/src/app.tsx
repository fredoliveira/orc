import { useEffect, useState } from 'react';
import { Header } from './components/header.js';
import { CreateProjectDialog } from './components/create-project-dialog.js';
import { Board } from './components/board.js';
import { TaskDrawer } from './components/task-drawer.js';
import { useProjects } from './lib/queries.js';

export const App = () => {
  const projects = useProjects();
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);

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
      />
      <main className="flex-1 overflow-hidden">
        {selectedProjectId ? (
          <Board projectId={selectedProjectId} onOpenTask={setOpenTaskId} />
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
