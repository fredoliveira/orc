import { readFileSync } from 'node:fs';
import { Command } from 'commander';
import { client, type Lane, type Task } from '../client.js';
import { formatTable, print, printErr, printJson } from '../util/output.js';

const TaskShortHeaders = ['id', 'lane', 'status', 'attempts', 'last_check', 'title'] as const;

const taskRow = (task: Task, laneNameById: Map<string, string>): string[] => {
  const lastFail = [...task.artifact.checks].reverse().find((c) => c.result === 'fail');
  return [
    task.id,
    laneNameById.get(task.current_lane_id) ?? task.current_lane_id,
    task.status,
    String(task.artifact.implementations.length),
    lastFail ? `fail:${lastFail.guardrail}` : '',
    task.title,
  ];
};

const resolveLaneRef = (lanes: ReadonlyArray<Lane>, ref: string): Lane | null => {
  if (ref.startsWith('lan_')) return lanes.find((l) => l.id === ref) ?? null;
  return lanes.find((l) => l.name === ref) ?? null;
};

export const tasksCommand = (): Command => {
  const cmd = new Command('tasks').description('Tasks — the unit of agent work');

  cmd
    .command('list')
    .description('List tasks in a project')
    .requiredOption('--project <id>', 'project id (prj_...)')
    .option('--lane <name-or-id>', 'filter to a single lane by name or id')
    .option('--status <s>', 'filter by status (active | blocked)')
    .option('--json', 'emit JSON instead of a table')
    .action(
      async (opts: { project: string; lane?: string; status?: string; json?: boolean }) => {
        const [proj, { tasks }] = await Promise.all([
          client.getProject(opts.project),
          client.listProjectTasks(opts.project),
        ]);
        const laneNameById = new Map(proj.lanes.map((l) => [l.id, l.name] as const));
        let filtered = tasks;
        if (opts.lane) {
          const lane = resolveLaneRef(proj.lanes, opts.lane);
          if (!lane) {
            printErr(`Lane "${opts.lane}" not found in this project.`);
            process.exitCode = 1;
            return;
          }
          filtered = filtered.filter((t) => t.current_lane_id === lane.id);
        }
        if (opts.status) {
          filtered = filtered.filter((t) => t.status === opts.status);
        }
        if (opts.json) {
          printJson(filtered);
          return;
        }
        print(
          formatTable(
            [...TaskShortHeaders],
            filtered.map((t) => taskRow(t, laneNameById)),
          ),
        );
      },
    );

  cmd
    .command('get')
    .description(
      'Open a server-side run snapshot and return the composed context. The frozen bytes are reachable by run_id even if the project / lane / skills are later edited.',
    )
    .argument('<id>', 'task id (tsk_...)')
    .option('--no-run', 'fetch the live task without opening a run snapshot')
    .option('--json', 'emit JSON instead of text')
    .action(async (id: string, opts: { run?: boolean; json?: boolean }) => {
      if (opts.run === false) {
        const result = await client.getTask(id);
        if (opts.json) {
          printJson(result);
          return;
        }
        printErr(`# task ${result.task.id} (live; no run snapshot)`);
        printErr(`# composition v${result.composed_context.composition_version} · ~${result.composed_context.approx_token_count} tokens`);
        print(result.composed_context.text);
        return;
      }
      const result = await client.openRun(id);
      if (opts.json) {
        printJson(result);
        return;
      }
      printErr(`# run_id: ${result.run.id}`);
      printErr(`# task: ${result.run.task_id} · lane: ${result.run.lane_id}`);
      printErr(`# composition v${result.composed_context.composition_version} · ~${result.composed_context.approx_token_count} tokens`);
      print(result.composed_context.text);
    });

  cmd
    .command('artifact')
    .description("Print a task's full artifact (system of record)")
    .argument('<id>', 'task id (tsk_...)')
    .option('--json', 'emit JSON instead of text')
    .action(async (id: string, opts: { json?: boolean }) => {
      const { task } = await client.getTask(id);
      if (opts.json) {
        printJson(task.artifact);
        return;
      }
      const a = task.artifact;
      print(`# artifact for ${task.id}  (version ${a.artifact_version})`);
      print(`status: ${task.status}`);
      print(`current_lane: ${task.current_lane_id}`);
      print('');
      print(`## implementations (${a.implementations.length})`);
      for (const i of a.implementations) {
        print(`  - attempt ${i.attempt}  ${i.submitted_at}  ${i.diff_ref}`);
        if (i.summary) print(`    summary: ${i.summary.split('\n')[0]}`);
      }
      print('');
      print(`## checks (${a.checks.length})`);
      for (const c of a.checks) {
        print(`  - ${c.result.toUpperCase()}  ${c.guardrail}  on lane ${c.lane}  ${c.evaluated_at}`);
        if (c.result === 'fail') {
          const firstLine = c.details.split('\n')[0] ?? '';
          print(`    ${firstLine}`);
        }
      }
      print('');
      print(`## transitions (${a.transitions.length})`);
      for (const t of a.transitions) {
        const blocked = t.blocked_by && t.blocked_by.length > 0 ? `  blocked_by: ${t.blocked_by.join(', ')}` : '';
        print(`  - ${t.from} -> ${t.to}  ${t.at}${blocked}`);
      }
    });

  cmd
    .command('submit')
    .description('Append an implementation attempt; flips status blocked→active')
    .argument('<id>', 'task id (tsk_...)')
    .requiredOption('--diff-ref <ref>', 'identifier of the diff (e.g. gh:org/repo@abc)')
    .requiredOption('--summary <text>', 'or "-" to read summary from stdin')
    .option(
      '--files-touched <file...>',
      'one or more file paths; repeat the flag or pass space-separated',
    )
    .option('--diff-content-file <path>', 'path to a unified diff to attach (no-secrets-in-diff reads this)')
    .option('--deps <dep...>', 'comma-separated or repeated deps added (no-disallowed-deps reads this)')
    .option('--tests-passed', 'mark tests-pass: true (without further detail)')
    .option('--tests-output-file <path>', 'attach a tests.output blob alongside --tests-passed/false')
    .option('--tests-failed', 'mark tests-pass: false')
    .option('--json', 'emit JSON instead of text')
    .action(
      async (
        id: string,
        opts: {
          diffRef: string;
          summary: string;
          filesTouched?: string[];
          diffContentFile?: string;
          deps?: string[];
          testsPassed?: boolean;
          testsFailed?: boolean;
          testsOutputFile?: string;
          json?: boolean;
        },
      ) => {
        const summary =
          opts.summary === '-' ? readFileSync(0, 'utf8') : opts.summary;
        const diff_content = opts.diffContentFile
          ? readFileSync(opts.diffContentFile, 'utf8')
          : undefined;
        const deps_added =
          opts.deps && opts.deps.length > 0
            ? opts.deps.flatMap((d) => d.split(',').map((s) => s.trim()).filter(Boolean))
            : undefined;
        let tests: { passed: boolean; output?: string } | undefined;
        if (opts.testsPassed || opts.testsFailed) {
          tests = { passed: !!opts.testsPassed };
          if (opts.testsOutputFile) tests.output = readFileSync(opts.testsOutputFile, 'utf8');
        }
        const updated = await client.submitImplementation(id, {
          diff_ref: opts.diffRef,
          summary,
          files_touched: opts.filesTouched,
          diff_content,
          deps_added,
          tests,
        });
        if (opts.json) {
          printJson(updated);
          return;
        }
        const latest = updated.artifact.implementations[updated.artifact.implementations.length - 1];
        print(`submitted attempt ${latest?.attempt ?? '?'} on ${updated.id}`);
        print(`status: ${updated.status}`);
      },
    );

  cmd
    .command('transition')
    .description('Request a lane transition; surfaces blocked checks inline')
    .argument('<id>', 'task id (tsk_...)')
    .requiredOption('--to <lane>', 'target lane name (e.g. review) or id (lan_...)')
    .option('--json', 'emit JSON instead of text')
    .action(async (id: string, opts: { to: string; json?: boolean }) => {
      const { task } = await client.getTask(id);
      const proj = await client.getProject(task.project_id);
      const target = resolveLaneRef(proj.lanes, opts.to);
      if (!target) {
        printErr(`Lane "${opts.to}" not found in this task's project.`);
        process.exitCode = 1;
        return;
      }
      const result = await client.transition(id, target.id);
      if (opts.json) {
        printJson(result);
        return;
      }
      const laneName =
        proj.lanes.find((l) => l.id === result.task.current_lane_id)?.name ??
        result.task.current_lane_id;
      print(`transition ${result.blocked ? 'BLOCKED' : 'OK'}`);
      print(`task: ${result.task.id} now in ${laneName} (status: ${result.task.status})`);
      if (result.ran_checks.length > 0) {
        print('');
        print('checks:');
        for (const c of result.ran_checks) {
          print(`  - ${c.result.toUpperCase()}  ${c.guardrail}`);
          if (c.result === 'fail') {
            for (const line of c.details.split('\n')) print(`      ${line}`);
          }
        }
      }
      if (result.blocked) process.exitCode = 2;
    });

  return cmd;
};
