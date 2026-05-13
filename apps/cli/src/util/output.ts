/**
 * The CLI is the canonical agent surface. Two output modes:
 *
 *   --json  — raw JSON, ready to pipe into jq or parse from a script
 *   default — compact human/agent-readable text
 *
 * Either is fine for an agent; the default text format aims to be
 * grep-friendly so an agent can extract IDs and statuses without
 * needing JSON parsing infrastructure.
 */

export interface OutputOptions {
  json?: boolean;
}

export const print = (text: string): void => {
  process.stdout.write(text);
  if (!text.endsWith('\n')) process.stdout.write('\n');
};

export const printJson = (value: unknown): void => {
  process.stdout.write(JSON.stringify(value, null, 2));
  process.stdout.write('\n');
};

export const printErr = (text: string): void => {
  process.stderr.write(text);
  if (!text.endsWith('\n')) process.stderr.write('\n');
};

export const formatTable = (
  headers: ReadonlyArray<string>,
  rows: ReadonlyArray<ReadonlyArray<string>>,
): string => {
  if (rows.length === 0) return '(none)';
  const widths = headers.map((h, i) =>
    Math.max(h.length, ...rows.map((r) => (r[i] ?? '').length)),
  );
  const fmt = (cols: ReadonlyArray<string>) =>
    cols.map((c, i) => c.padEnd(widths[i] ?? 0)).join('  ');
  return [fmt(headers), fmt(widths.map((w) => '-'.repeat(w))), ...rows.map(fmt)].join('\n');
};
