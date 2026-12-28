/**
 * LAW: EVERY TEST IS RUN BY SOMETHING, AND NOT TWICE (2026-12-22, 2026-12-28).
 *
 * 932 test files were run by no workflow and no npm script. Each pinned a fix
 * that could have come undone with every check green. Whatever no pull request
 * step starts now runs in the required TypeScript Check job. Until 2026-12-28
 * "listed" meant "named anywhere", also in an npm script nobody starts: two
 * scraper tests there had failed since December 26 and nothing said so.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { pullRequestCommands, unlistedTests } from '../scripts/ci/run-unlisted-tests.mjs';
import { testFiles } from '../scripts/ci/test-files.mjs';
import { sharedRunSpecifiers } from './helpers/shared-run-loader.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const gate = readFileSync(new URL('../.github/workflows/build-safety-gate.yml', import.meta.url), 'utf8');

test('a required job runs the leftover tests and can fail on them', () => {
    const job = gate.slice(gate.indexOf('\n  type-check:\n'), gate.indexOf('\n  vercel-build-parity:\n'));
    assert.match(job, /name: TypeScript Check\n/);
    const step = job.split(/\n      - /).find((s) => s.includes('run-unlisted-tests.mjs'));
    assert.ok(step, 'the step is gone');
    assert.match(step, /\n        run: node scripts\/ci\/run-unlisted-tests\.mjs\s*$/m);
    // A simple change runs the ones that read it in safety-simple instead (2026-12-27).
    assert.deepEqual(step.match(/\n        if: .*/g), ["\n        if: needs.change.outputs.tier != 'simple'"]);
    assert.doesNotMatch(step, /continue-on-error|\|\| true/);
});

const pull = (steps, { on = 'on:\n  pull_request:\n', job = '' } = {}) =>
    `${on}jobs:\n  a:\n${job}    steps:\n${steps.map((step) => `      - run: ${step}\n`).join('')}`;

test('only what a pull request really starts counts as run', () => {
    const scripts = { 'test:a': 'node --test __tests__/a.test.mjs && npm run test:b', 'test:b': 'node --test __tests__/b.test.mjs', 'pretest:a': 'node --test __tests__/before.test.mjs', 'test:never': 'node --test __tests__/never.test.mjs' };
    const said = pullRequestCommands([
        pull(['npm run test:a', "'node --test __tests__/direct.test.mjs'"]),
        pull(['node --test __tests__/by-hand.test.mjs'], { on: 'on:\n  workflow_dispatch:\n' }),
        pull(['node --test __tests__/some-paths.test.mjs'], { on: "on:\n  pull_request:\n    paths: ['x/**']\n" }),
        pull(['node --test __tests__/live-only.test.mjs'], { job: "    if: ${{ github.event_name == 'workflow_dispatch' && inputs.live }}\n" }),
        pull(['node --test __tests__/either.test.mjs'], { job: "    if: github.event_name == 'merge_group' || github.event_name == 'pull_request'\n" }),
        pull(['|\n          # node --test __tests__/comment.test.mjs\n          true']),
    ], scripts);
    for (const name of ['a', 'b', 'before', 'direct', 'either']) assert.ok(said.includes(`/${name}.test.mjs`), name);
    for (const name of ['never', 'by-hand', 'some-paths', 'live-only', 'comment']) assert.ok(!said.includes(`/${name}.test.mjs`), name);
});

test('no test is left out of the set, and what another step runs is not run again', () => {
    const { run, postgres, python } = unlistedTests();
    assert.deepEqual(postgres, [], 'these need PostgreSQL 17 and no step with a server runs them: take them off shared-run-exclusions.json or give them a step');
    const shared = new Set(sharedRunSpecifiers().map((file) => file.replace('./', '__tests__/').replace('../', '')));
    assert.ok(shared.has('__tests__/every-test-is-run-by-something.law.test.mjs'));
    assert.deepEqual(run.filter((file) => shared.has(file)), [], 'the shared run has these');
    for (const file of ['src/lib/rewards/__tests__/transferMath.test.mjs', 'src/lib/__tests__/supabaseKeys.test.mjs']) assert.ok(run.includes(file), file);
    assert.ok(python.includes('scripts/test_scraper_watchdog.py'));
    // With no pull request step at all, everything is left over.
    const all = unlistedTests('');
    assert.ok(all.run.length + all.postgres.length >= testFiles(ROOT).length - 3);
});

test('a test file is somewhere these can find it', () => {
    const found = new Set(testFiles(ROOT));
    const lost = execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 }).split('\n')
        .filter((file) => /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(file) && !file.includes('_test-guards-exist'))
        // Browser specs, and one folder kept only to be read.
        .filter((file) => !found.has(file) && !/^(?:e2e|tests\/e2e|archive)\//.test(file));
    assert.deepEqual(lost, [], 'nothing runs these: move them to __tests__ and name them .test.mjs');
});
