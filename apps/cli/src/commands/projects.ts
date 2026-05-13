import { Command } from 'commander';
import { client } from '../client.js';
import { formatTable, print, printJson } from '../util/output.js';

export const projectsCommand = (): Command => {
  const cmd = new Command('projects').description('Workspace projects');

  cmd
    .command('list')
    .description('List all projects in the workspace')
    .option('--json', 'emit JSON instead of a table')
    .action(async (opts: { json?: boolean }) => {
      const { projects } = await client.listProjects();
      if (opts.json) {
        printJson(projects);
        return;
      }
      print(
        formatTable(
          ['id', 'name', 'updated_at'],
          projects.map((p) => [p.id, p.name, p.updated_at]),
        ),
      );
    });

  cmd
    .command('get')
    .description('Project + its lanes')
    .argument('<id>', 'project id (prj_...)')
    .option('--json', 'emit JSON instead of text')
    .action(async (id: string, opts: { json?: boolean }) => {
      const result = await client.getProject(id);
      if (opts.json) {
        printJson(result);
        return;
      }
      const { project, lanes } = result;
      print(`# ${project.name}`);
      print(`id: ${project.id}`);
      print('');
      print(project.context.trim() || '(no project context set)');
      print('');
      print('## Lanes');
      print(
        formatTable(
          ['order', 'name', 'id', 'entry/exit', 'skills', 'tools'],
          lanes.map((l) => [
            String(l.order),
            l.name,
            l.id,
            `${l.entry_criteria.length}/${l.exit_criteria.length}`,
            String(l.skill_refs.length),
            String(l.tools.length),
          ]),
        ),
      );
      if (project.disallowed_deps.length > 0) {
        print('');
        print('## Disallowed deps');
        for (const d of project.disallowed_deps) print(`- ${d}`);
      }
    });

  return cmd;
};
