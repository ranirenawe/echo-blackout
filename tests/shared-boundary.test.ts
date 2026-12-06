import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// shared/ must run anywhere (browser, Node server, tests): no browser APIs, no client code,
// no server code, no clocks or timers (time comes from ticks), no unseeded randomness.
const FORBIDDEN = ["from '../client", "from '../../client", 'window.', 'document.', 'localStorage', 'performance.',
                   'Math.random', 'AudioContext', 'getContext(', 'import.meta.env',
                   "from '../server", "from '../../server", "from 'node:", 'Date.now', 'new Date(', 'setTimeout', 'setInterval',
                   'process.', 'crypto.', 'require('];
const files = (dir: string): string[] => readdirSync(dir).flatMap(f => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
});

describe('shared/ boundary', () => {
  for (const f of files('shared')) it(`${f} uses no browser, Node or server APIs`, () => {
    const text = readFileSync(f, 'utf8');
    expect(FORBIDDEN.filter(w => text.includes(w))).toEqual([]);
  });
});
