import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { CheckSpec } from '../lib/api.js';
import { Button } from './ui/button.js';

export const KNOWN_GUARDRAILS = [
  'summary-present',
  'summary-completeness',
  'no-secrets-in-diff',
  'no-disallowed-deps',
  'tests-pass',
  'external-command',
] as const;

export interface CriteriaEditorProps {
  label: string;
  value: ReadonlyArray<CheckSpec>;
  onChange: (next: CheckSpec[]) => void;
}

interface Row {
  guardrail: string;
  configJson: string;
  configValid: boolean;
}

const toRow = (spec: CheckSpec): Row => {
  if (typeof spec === 'string') return { guardrail: spec, configJson: '', configValid: true };
  return {
    guardrail: spec.guardrail,
    configJson: spec.config ? JSON.stringify(spec.config, null, 2) : '',
    configValid: true,
  };
};

const fromRow = (row: Row): CheckSpec | null => {
  if (!row.guardrail) return null;
  if (!row.configJson.trim()) return row.guardrail;
  try {
    const parsed = JSON.parse(row.configJson);
    return { guardrail: row.guardrail, config: parsed };
  } catch {
    return null;
  }
};

export const CriteriaEditor = ({ label, value, onChange }: CriteriaEditorProps) => {
  const [rows, setRows] = useState<Row[]>(() => value.map(toRow));

  const update = (next: Row[]) => {
    setRows(next);
    const specs: CheckSpec[] = [];
    for (const r of next) {
      const s = fromRow(r);
      if (s !== null) specs.push(s);
    }
    onChange(specs);
  };

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wider text-[var(--color-muted)]">
          {label}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() =>
            update([...rows, { guardrail: 'summary-present', configJson: '', configValid: true }])
          }
        >
          + Add
        </Button>
      </div>
      {rows.length === 0 && (
        <div className="rounded-md border border-dashed border-[var(--color-border)] px-3 py-3 text-center text-[10px] uppercase tracking-wider text-[var(--color-muted)]">
          No criteria
        </div>
      )}
      <ul className="space-y-2">
        {rows.map((row, idx) => (
          <li key={idx} className="rounded-md border border-[var(--color-border)] p-2">
            <div className="flex items-center gap-2">
              <select
                value={row.guardrail}
                onChange={(e) => {
                  const next = [...rows];
                  next[idx] = { ...row, guardrail: e.target.value };
                  update(next);
                }}
                className="flex-1 rounded-md border border-[var(--color-border)] bg-[var(--color-canvas)] px-2 py-1 text-sm outline-none focus:border-[var(--color-accent)]"
              >
                {KNOWN_GUARDRAILS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => update(rows.filter((_, i) => i !== idx))}
                aria-label="Remove"
                className="rounded-md p-1.5 text-[var(--color-muted)] hover:bg-[var(--color-surface-2)] hover:text-red-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
            <textarea
              value={row.configJson}
              onChange={(e) => {
                const next = [...rows];
                let valid = true;
                if (e.target.value.trim()) {
                  try {
                    JSON.parse(e.target.value);
                  } catch {
                    valid = false;
                  }
                }
                next[idx] = { ...row, configJson: e.target.value, configValid: valid };
                update(next);
              }}
              rows={row.configJson ? Math.min(6, row.configJson.split('\n').length + 1) : 1}
              placeholder='config (optional JSON), e.g. {"command":"npm test"}'
              className={`mt-1.5 block w-full resize-none rounded-md border bg-[var(--color-canvas)] px-2 py-1 font-mono text-xs outline-none ${
                row.configValid ? 'border-[var(--color-border)]' : 'border-red-500/40 text-red-300'
              }`}
            />
          </li>
        ))}
      </ul>
    </div>
  );
};
