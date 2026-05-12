import type { Lane } from './schemas/lane.js';
import type { Project } from './schemas/project.js';
import type { Skill } from './schemas/skill.js';
import type { Task } from './schemas/task.js';
import type { CheckSpec } from './schemas/check-spec.js';
import { normalizeCheckSpec } from './schemas/check-spec.js';

export const COMPOSITION_VERSION = 1 as const;

export interface ComposeInputs {
  project: Project;
  lane: Lane;
  /** Skills referenced by the lane, resolved in `skill_refs` order. */
  skills: ReadonlyArray<Skill>;
  task: Task;
}

export interface ComposedContext {
  text: string;
  composition_version: typeof COMPOSITION_VERSION;
  approx_token_count: number;
}

/**
 * project + lane + task → composed-context string.
 *
 * Deterministic and byte-stable for identical inputs. Nothing in here
 * may call Date.now(), Math.random(), or any other non-pure source —
 * agents will be built against this exact byte sequence (plan §
 * "Durable surfaces"). Versioned via COMPOSITION_VERSION.
 */
export const composeContext = (inputs: ComposeInputs): ComposedContext => {
  const text = renderComposition(inputs);
  return {
    text,
    composition_version: COMPOSITION_VERSION,
    approx_token_count: approxTokenCount(text),
  };
};

/**
 * Cheap, pessimistic token-count approximation: chars/4. Good enough
 * to show users "this is roughly N tokens"; swapped for a real
 * tokenizer when we add prompt caching in M4 (impl plan §M4).
 */
export const approxTokenCount = (text: string): number => Math.ceil(text.length / 4);

const renderComposition = ({ project, lane, skills, task }: ComposeInputs): string => {
  const sections: string[] = [];

  sections.push(`# Project: ${project.name}`);
  sections.push(project.context.trim().length > 0 ? project.context.trim() : '_(no project context set)_');

  sections.push(renderLane(lane, skills));
  sections.push(renderTask(task));

  return sections.join('\n\n') + '\n';
};

const renderLane = (lane: Lane, skills: ReadonlyArray<Skill>): string => {
  const lines: string[] = [];
  lines.push(`# Lane: ${lane.name} (order ${lane.order})`);

  if (lane.purpose.trim().length > 0) {
    lines.push('', '## Purpose', lane.purpose.trim());
  }

  lines.push('', '## Entry criteria', renderCriteria(lane.entry_criteria));
  lines.push('', '## Exit criteria', renderCriteria(lane.exit_criteria));

  lines.push('', '## Allowed tools', lane.tools.length > 0 ? lane.tools.map((t) => `- ${t}`).join('\n') : '_(none)_');

  if (skills.length > 0) {
    lines.push('', '## Skills');
    for (const skill of skills) {
      lines.push('', `### ${skill.name}`, skill.content);
    }
  }

  return lines.join('\n');
};

const renderCriteria = (criteria: ReadonlyArray<CheckSpec>): string => {
  if (criteria.length === 0) return '_(none)_';
  return criteria
    .map((c) => {
      const n = normalizeCheckSpec(c);
      if (!n.config || Object.keys(n.config).length === 0) return `- ${n.guardrail}`;
      return `- ${n.guardrail} ${JSON.stringify(sortedKeys(n.config))}`;
    })
    .join('\n');
};

const renderTask = (task: Task): string => {
  const lines: string[] = [];
  lines.push(`# Task: ${task.title}`);
  lines.push('', `Status: \`${task.status}\``);
  if (task.description.trim().length > 0) {
    lines.push('', '## Description', task.description.trim());
  }

  const artifact = task.artifact;

  lines.push('', `## Implementations (${artifact.implementations.length})`);
  if (artifact.implementations.length === 0) {
    lines.push('_(none yet)_');
  } else {
    for (const impl of artifact.implementations) {
      lines.push(
        '',
        `### Attempt ${impl.attempt} — submitted ${impl.submitted_at}`,
        `diff: ${impl.diff_ref}`,
        `summary: ${impl.summary}`,
        impl.files_touched.length > 0
          ? `files:\n${impl.files_touched.map((f) => `  - ${f}`).join('\n')}`
          : 'files: _(none)_',
      );
    }
  }

  lines.push('', `## Checks (${artifact.checks.length})`);
  if (artifact.checks.length === 0) {
    lines.push('_(none yet)_');
  } else {
    for (const ch of artifact.checks) {
      lines.push(
        '',
        `### ${ch.guardrail} on lane ${ch.lane} — ${ch.result} at ${ch.evaluated_at}`,
        ch.details,
      );
    }
  }

  lines.push('', '## Transitions');
  if (artifact.transitions.length === 0) {
    lines.push('_(none yet)_');
  } else {
    for (const t of artifact.transitions) {
      const blocked = t.blocked_by && t.blocked_by.length > 0 ? ` — blocked by: ${t.blocked_by.join(', ')}` : '';
      lines.push(`- ${t.from} → ${t.to} at ${t.at}${blocked}`);
    }
  }

  return lines.join('\n');
};

/**
 * Re-emit an object with keys in sorted order so the rendered output
 * doesn't depend on property-insertion order coming out of JSON.parse.
 */
const sortedKeys = <T extends Record<string, unknown>>(o: T): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(o).sort()) {
    out[k] = o[k];
  }
  return out;
};
