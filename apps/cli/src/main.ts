#!/usr/bin/env node
import { Command } from 'commander';
import { CliApiError } from './client.js';
import { projectsCommand } from './commands/projects.js';
import { tasksCommand } from './commands/tasks.js';
import { printErr } from './util/output.js';

const program = new Command();

program
  .name('orc')
  .description('Orc CLI — the canonical agent surface for the Orc control plane.')
  .version('0.0.0')
  .addHelpText(
    'after',
    [
      '',
      'Environment:',
      '  ORC_API_URL     base URL of the Orc API (default: http://localhost:3001)',
      '',
      'Examples:',
      '  $ orc projects list',
      '  $ orc tasks list --project prj_XYZ --lane implementation',
      '  $ orc tasks get tsk_ABC                              # opens a run snapshot',
      '  $ orc tasks submit tsk_ABC --diff-ref gh:org/r@abc --summary "..."',
      '  $ orc tasks transition tsk_ABC --to review',
      '',
    ].join('\n'),
  );

program.addCommand(projectsCommand());
program.addCommand(tasksCommand());

const run = async () => {
  try {
    await program.parseAsync(process.argv);
  } catch (err) {
    if (err instanceof CliApiError) {
      printErr(`error: ${err.message}`);
      if (err.body && typeof err.body === 'object') {
        printErr(JSON.stringify(err.body, null, 2));
      }
      process.exitCode = 1;
      return;
    }
    if (err instanceof Error) {
      printErr(`error: ${err.message}`);
    } else {
      printErr(`error: ${String(err)}`);
    }
    process.exitCode = 1;
  }
};

run();
