/**
 * A share image asks nobody without a time limit (2027-01-02).
 *
 * /api/og/tool-card read a trivia result with no limit. One read never answered, the image took the
 * whole 300 seconds the host allows, and the visitor saw a broken picture. Every other image already
 * had a limit, so this is the rule they all keep.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const ROOT = new URL('../', import.meta.url);

test('every read a share image makes has a time limit', () => {
  const files = execFileSync('git', ['ls-files', 'pages/api/og'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter((f) => f.endsWith('.js'));
  assert.equal(files.length > 10, true);
  const unlimited = [];
  for (const file of files) {
    const text = readFileSync(new URL(file, ROOT), 'utf8');
    for (const call of text.matchAll(/\bfetch(?:Impl)?\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)/g)) {
      // A file shipped with the function is read from disk, not from another server.
      if (/import\.meta\.url/.test(call[0]) || /signal/.test(call[0])) continue;
      unlimited.push(`${file}: ${call[0].slice(0, 90)}`);
    }
  }
  assert.deepEqual(unlimited, []);
});
