import { emptyArtifact } from '@orc/shared';
import { describe, expect, it } from 'bun:test';
import { noSecretsInDiff } from './no-secrets-in-diff.js';

const baseInput = () => ({
  composedContext: '',
  taskArtifact: emptyArtifact(),
  laneId: 'lan_00000000000000000000000000000001',
  project: { id: 'prj_00000000000000000000000000000002', disallowed_deps: [] },
});

const submit = (diff_content?: string) => ({
  attempt: 1,
  submitted_at: '2026-05-12T14:00:00.000Z',
  diff_ref: 'gh:org/repo@abc',
  summary: 's',
  files_touched: [],
  ...(diff_content !== undefined ? { diff_content } : {}),
});

describe('no-secrets-in-diff', () => {
  it('fails when no implementation has been submitted', async () => {
    const r = await noSecretsInDiff(baseInput());
    expect(r.result).toBe('fail');
    expect(r.details).toMatch(/no implementation/i);
  });

  it('fails when diff_content is not provided', async () => {
    const input = baseInput();
    input.taskArtifact.implementations.push(submit());
    const r = await noSecretsInDiff(input);
    expect(r.result).toBe('fail');
    expect(r.details).toMatch(/diff_content/);
  });

  it('passes on a clean diff', async () => {
    const input = baseInput();
    input.taskArtifact.implementations.push(submit('+const x = 1;\n+const y = "hello";'));
    const r = await noSecretsInDiff(input);
    expect(r.result).toBe('pass');
  });

  it('catches an AWS access key in an added line', async () => {
    const input = baseInput();
    input.taskArtifact.implementations.push(
      submit('+const KEY = "AKIAIOSFODNN7EXAMPLE";'),
    );
    const r = await noSecretsInDiff(input);
    expect(r.result).toBe('fail');
    expect(r.details).toMatch(/AWS access key/);
  });

  it('catches a private key block', async () => {
    const input = baseInput();
    input.taskArtifact.implementations.push(
      submit('+-----BEGIN RSA PRIVATE KEY-----\n+MIIEpAIBAAKC...'),
    );
    const r = await noSecretsInDiff(input);
    expect(r.result).toBe('fail');
    expect(r.details).toMatch(/Private key block/);
  });

  it('ignores secrets in REMOVED lines', async () => {
    const input = baseInput();
    input.taskArtifact.implementations.push(
      submit('-const KEY = "AKIAIOSFODNN7EXAMPLE";\n+const KEY = process.env.AWS_KEY;'),
    );
    const r = await noSecretsInDiff(input);
    expect(r.result).toBe('pass');
  });

  it('does not false-flag the +++ b/file header', async () => {
    const input = baseInput();
    input.taskArtifact.implementations.push(
      submit('--- a/foo.ts\n+++ b/foo.ts\n+const x = 1;'),
    );
    const r = await noSecretsInDiff(input);
    expect(r.result).toBe('pass');
  });
});
