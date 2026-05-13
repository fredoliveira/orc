import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import type { Guardrail } from '../types.js';

const DEFAULT_SECTIONS = ['what', 'why', 'impact'] as const;
const MODEL = 'claude-sonnet-4-6';
const MAX_TOKENS = 1024;

const SECTION_LABELS: Record<string, string> = {
  what: 'WHAT — what changed (files/components/behavior)',
  why: 'WHY — motivation, the problem being solved, or the goal',
  impact: 'IMPACT — downstream effect, risk, or who is affected',
};

const ConfigSchema = z
  .object({
    required_sections: z.array(z.string().min(1)).optional(),
  })
  .optional();

const JudgeVerdict = z.object({
  result: z.enum(['pass', 'fail']),
  details: z.string().describe('one short paragraph explaining the verdict, written for the agent that will retry'),
});

let _client: Anthropic | null = null;
const getClient = (): Anthropic => {
  if (_client) return _client;
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error(
      'summary-completeness needs ANTHROPIC_API_KEY. Either set it on the API process or detach this check from the lane.',
    );
  }
  _client = new Anthropic();
  return _client;
};

const SYSTEM_INSTRUCTIONS = [
  'You are "summary-completeness", a guardrail evaluating whether an implementation attempt\'s summary covers a configured set of required sections.',
  '',
  'You will receive:',
  '  1. <context> — the full composed context for the task (project, lane, task state). Use this to understand what work was being done.',
  '  2. The latest implementation attempt\'s summary text.',
  '  3. A list of required sections (e.g. WHAT, WHY, IMPACT).',
  '',
  'Return PASS when the summary substantively addresses every required section. A section is "substantively addressed" when a reader could state the change\'s shape (what), the motivation (why), or the downstream effect (impact) from the summary alone — single-word placeholders ("fix", "TBD") or empty headings do not count.',
  '',
  'Return FAIL when any required section is missing or so thin that the next reader cannot act on it.',
  '',
  'Be specific and brief in your reasoning. Address the operating agent that will retry: tell them which section is missing or thin, and what to add. Do not paraphrase the summary back at them; do not include the summary text in your response.',
].join('\n');

export const summaryCompleteness: Guardrail = async ({
  composedContext,
  taskArtifact,
  config,
}) => {
  const parsed = ConfigSchema.safeParse(config);
  if (!parsed.success) {
    return {
      result: 'fail',
      details: `summary-completeness is misconfigured: ${parsed.error.issues
        .map((i) => `${i.path.join('.')}: ${i.message}`)
        .join('; ')}.`,
    };
  }
  const requiredSections = parsed.data?.required_sections ?? [...DEFAULT_SECTIONS];

  const latest = taskArtifact.implementations.at(-1);
  if (!latest) {
    return {
      result: 'fail',
      details: 'No implementation attempts have been submitted on this task.',
    };
  }
  if (latest.summary.trim().length === 0) {
    return {
      result: 'fail',
      details: `Attempt ${latest.attempt} has an empty summary; summary-completeness cannot evaluate.`,
    };
  }

  const client = getClient();
  const sectionLines = requiredSections.map((s) => `  - ${SECTION_LABELS[s] ?? s}`).join('\n');
  const userMessage = [
    `Evaluate attempt ${latest.attempt}'s summary against these required sections:`,
    sectionLines,
    '',
    'Summary:',
    '"""',
    latest.summary,
    '"""',
  ].join('\n');

  const response = await client.messages.parse({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    thinking: { type: 'disabled' },
    output_config: {
      effort: 'low',
      format: zodOutputFormat(JudgeVerdict),
    },
    system: [
      // Cached: identical across every summary-completeness call.
      { type: 'text', text: SYSTEM_INSTRUCTIONS, cache_control: { type: 'ephemeral' } },
      // Cached per task state: same project + lane state across repeated attempts hits cache.
      { type: 'text', text: `<context>\n${composedContext}\n</context>`, cache_control: { type: 'ephemeral' } },
    ],
    messages: [{ role: 'user', content: userMessage }],
  });

  if (!response.parsed_output) {
    return {
      result: 'fail',
      details: `summary-completeness could not parse the judge response. stop_reason: ${response.stop_reason}. Try again or detach this check.`,
    };
  }
  return response.parsed_output;
};
