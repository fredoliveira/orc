import { exec, type ExecException } from 'node:child_process';
import { z } from 'zod';
import type { Guardrail } from '../types.js';

const ConfigSchema = z.object({
  command: z.string().min(1),
  cwd: z.string().optional(),
  timeout_ms: z.number().int().positive().default(600_000),
});

const MAX_OUTPUT_BYTES = 8 * 1024;
const MAX_BUFFER_BYTES = 64 * 1024;

/**
 * Shells out a command and reports pass on exit 0. Plan §M4 ergonomics:
 * - required timeout (default ~10 min)
 * - bounded output capture (~8KB, middle-truncated so the start and
 *   end both survive; failing tools usually summarize at the end)
 * - explicit working-directory contract: defaults to the API process's
 *   CWD, configurable per-criterion
 *
 * SECURITY: this executes arbitrary shell on the API host. v1 ships
 * without auth (spec §8.5), so anyone with API access can RCE the
 * host through any lane that attaches this check. Acknowledged
 * trade-off for the prototype — do not deploy v1 to a host that
 * matters until auth lands.
 */
export const externalCommand: Guardrail = async ({ config, taskArtifact }) => {
  const parsed = ConfigSchema.safeParse(config ?? {});
  if (!parsed.success) {
    return {
      result: 'fail',
      details: `external-command is misconfigured: ${parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join('; ')}.`,
    };
  }
  const { command, cwd, timeout_ms } = parsed.data;

  const started = Date.now();
  const outcome = await runShell(command, cwd, timeout_ms);
  const elapsed_ms = Date.now() - started;

  const captured = middleTruncate(combineStreams(outcome.stdout, outcome.stderr), MAX_OUTPUT_BYTES);
  const header = `command: ${command}\ncwd: ${cwd ?? '(api process default)'}\nelapsed: ${elapsed_ms}ms`;

  if (outcome.kind === 'timeout') {
    return {
      result: 'fail',
      details: `external-command timed out after ${timeout_ms}ms.\n${header}\n--- output (truncated) ---\n${captured || '(no output captured)'}`,
    };
  }
  if (outcome.kind === 'exec-error') {
    return {
      result: 'fail',
      details: `external-command could not be invoked: ${outcome.message}\n${header}`,
    };
  }

  const tail = captured.length > 0 ? `\n--- output ---\n${captured}` : '';
  if (outcome.exit_code === 0) {
    return { result: 'pass', details: `Exit code 0.\n${header}${tail}` };
  }
  // Latest impl is referenced for the agent's retry context.
  const latest = taskArtifact.implementations.at(-1);
  const attempt = latest ? ` after attempt ${latest.attempt}` : '';
  return {
    result: 'fail',
    details: `Exit code ${outcome.exit_code} (non-zero = fail)${attempt}.\n${header}${tail}`,
  };
};

type ShellOutcome =
  | { kind: 'exit'; exit_code: number; stdout: string; stderr: string }
  | { kind: 'timeout'; stdout: string; stderr: string }
  | { kind: 'exec-error'; message: string; stdout: string; stderr: string };

const runShell = (command: string, cwd: string | undefined, timeout_ms: number): Promise<ShellOutcome> =>
  new Promise((resolve) => {
    const child = exec(
      command,
      { cwd, timeout: timeout_ms, maxBuffer: MAX_BUFFER_BYTES, windowsHide: true },
      (err, stdout, stderr) => {
        const out = stdout.toString();
        const errOut = stderr.toString();
        if (!err) return resolve({ kind: 'exit', exit_code: 0, stdout: out, stderr: errOut });
        const e = err as ExecException;
        if (e.killed && e.signal === 'SIGTERM') {
          return resolve({ kind: 'timeout', stdout: out, stderr: errOut });
        }
        if (typeof e.code === 'number') {
          return resolve({ kind: 'exit', exit_code: e.code, stdout: out, stderr: errOut });
        }
        resolve({
          kind: 'exec-error',
          message: e.message,
          stdout: out,
          stderr: errOut,
        });
      },
    );
    // Unref so a slow shell doesn't keep the test process alive past the test's own timeout.
    child.unref();
  });

const combineStreams = (stdout: string, stderr: string): string => {
  if (stderr.length === 0) return stdout;
  if (stdout.length === 0) return `[stderr]\n${stderr}`;
  return `[stdout]\n${stdout}\n[stderr]\n${stderr}`;
};

const middleTruncate = (s: string, max: number): string => {
  if (s.length <= max) return s;
  const half = Math.floor((max - 80) / 2);
  return `${s.slice(0, half)}\n[... ${s.length - 2 * half} chars truncated ...]\n${s.slice(-half)}`;
};
