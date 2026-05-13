import { describe, expect, it } from 'vitest';
import { formatTable } from './output.js';

describe('formatTable', () => {
  it('aligns columns to the widest cell', () => {
    const out = formatTable(['id', 'name'], [['1', 'short'], ['10000', 'a much longer one']]);
    const lines = out.split('\n');
    expect(lines).toHaveLength(4); // header, rule, 2 rows
    expect(lines[0]).toBe('id     name             ');
    expect(lines[1]).toBe('-----  -----------------');
  });

  it('returns "(none)" when there are no rows', () => {
    expect(formatTable(['a'], [])).toBe('(none)');
  });
});
