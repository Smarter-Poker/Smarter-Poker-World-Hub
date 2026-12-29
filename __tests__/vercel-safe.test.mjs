import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const helper = fileURLToPath(new URL('../scripts/vercel-safe.sh', import.meta.url));

test('World Hub verification from an unlinked directory never provisions a project', t => {
  const dir = mkdtempSync(join(tmpdir(), 'hub-verification-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const auth = join(dir, 'Library/Application Support/com.vercel.cli');
  mkdirSync(auth, { recursive: true });
  writeFileSync(join(auth, 'auth.json'), '{}');
  const mock = join(dir, 'vercel');
  writeFileSync(mock, '#!/bin/sh\nprintf "%s\\n" "$@"\n');
  chmodSync(mock, 0o700);
  const run = (...args) => spawnSync('bash', [helper, ...args], {
    cwd: dir, encoding: 'utf8', env: { HOME: dir, PATH: dir + ':/usr/bin:/bin' },
  });
  const node = join(dir, 'node');
  writeFileSync(node, '#!/bin/sh\nexit 1\n');
  chmodSync(node, 0o700);
  const child = ['--', 'node', 'check receipt.mjs', '--project', 'child'];
  const check = run('env', 'run', '-e', 'production', ...child);
  assert.equal(check.status, 0, check.stderr);
  assert.deepEqual(check.stdout.trim().split('\n'), [
    'env', 'run', '--project', 'prj_op66GkZyZcygXQKm76iyycfVFAQx',
    '--scope', 'smarter-poker', '--non-interactive', '-e', 'production', '--', node, ...child.slice(2),
  ]);
  assert.equal(run('env', 'run', '--', 'true').status, 0);
  assert.deepEqual(run('env', 'run', '--', 'node', '--version').stdout.trim().split('\n').slice(-3), ['--', node, '--version']);
  assert.deepEqual(run('env', 'run', '--', 'other', 'node').stdout.trim().split('\n').slice(-3), ['--', 'other', 'node']);
  rmSync(node);
  const noNode = spawnSync('/bin/bash', [helper, 'env', 'run', '--', 'node', 'check.mjs'], {
    cwd:dir, encoding:'utf8', env:{ HOME:dir, PATH:dir },
  });
  assert.equal(noNode.status,2);
  assert.equal(noNode.stdout,'');
  assert.equal(existsSync(join(dir, '.vercel')), false);
  for (const args of [
    [], ['--yes'], ['env', 'run', '-e', '--project', ...child], ['link', '--yes'], ['project', 'add', 'scratch'], ['env', 'run', '--project=other', ...child],
    ['env', 'run', '--scope', 'other', ...child], ['env', 'run', 'node'], ['env', 'run', '--'],
  ]) {
    const failure = run(...args);
    assert.equal(failure.status, 2);
    assert.equal(failure.stdout, '');
  }
  assert.equal(run('inspect', 'dpl_example').stdout, 'inspect\ndpl_example\n');
});
