/** scripts/ci/name-the-failing-test.mjs says why. This runs real failing files through it. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const REPORTER = join(ROOT, 'scripts/ci/name-the-failing-test.mjs');

function annotations(source, first = 'spec') {
  const folder = mkdtempSync(join(tmpdir(), 'named-'));
  try {
    writeFileSync(join(folder, 'one.test.mjs'), source);
    const env = { ...process.env };
    delete env.NODE_TEST_CONTEXT;
    const ran = spawnSync(process.execPath, ['--test',
      `--test-reporter=${first}`, '--test-reporter-destination=stdout',
      `--test-reporter=${REPORTER}`, '--test-reporter-destination=stdout', 'one.test.mjs'],
    { cwd: folder, env, encoding: 'utf8' });
    return { status: ran.status, lines: ran.stdout.split('\n').filter((line) => line.startsWith('::')) };
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

test('each failed test is named once, with its file and its reason', () => {
  const { status, lines } = annotations(`
    import { describe, test } from 'node:test';
    import assert from 'node:assert/strict';
    test('fine', () => {});
    test('not yet', { todo: true }, () => { throw new Error('known'); });
    describe('a group', () => {
      test('routes: a, b', () => { assert.ok(false, 'about 1952 routes\\nbudget 1950 (97%)'); });
    });`);
  assert.notEqual(status, 0);
  assert.equal(lines.length, 1, lines.join('\n'));
  assert.match(lines[0], /^::error file=one\.test\.mjs,line=\d+,title=routes%3A a%2C b::about 1952 routes%0Abudget 1950 \(97%25\)/);
});

test('a file that cannot load is named, a passing run says nothing, and a flood is counted', () => {
  assert.equal(annotations(`import './missing.mjs';`).lines.length, 1);
  assert.deepEqual(annotations(`import test from 'node:test'; test('fine', () => {});`), { status: 0, lines: [] });
  const flood = annotations(`import test from 'node:test'; for (let i = 0; i < 14; i += 1) test('n' + i, () => { throw new Error('no'); });`, 'dot').lines;
  assert.equal(flood.length, 10);
  assert.match(flood[9], /title=5 more tests failed/);
});

test('the two steps that run the most tests use it', () => {
  const use = '--test-reporter=./scripts/ci/name-the-failing-test.mjs';
  const gate = readFileSync(join(ROOT, '.github/workflows/build-safety-gate.yml'), 'utf8');
  const step = gate.slice(gate.indexOf('- name: "CHECK 8: Auth-critical files exist"')).split(/\n      - name: /)[0];
  assert.ok(step.includes(use));
  assert.ok(readFileSync(join(ROOT, 'scripts/ci/run-unlisted-tests.mjs'), 'utf8').includes(use));
});
