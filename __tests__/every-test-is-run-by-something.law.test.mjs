/**
 * LAW: EVERY TEST IS RUN BY SOMETHING (2026-12-22).
 *
 * 932 test files were run by no workflow and no npm script. Each pinned a fix
 * that could have come undone with every check green. Whatever no workflow lists
 * now runs in the required TypeScript Check job.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { unlistedTests } from '../scripts/ci/run-unlisted-tests.mjs';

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

test('a test nobody lists is in the set, and only PostgreSQL 17 keeps one out', () => {
    const { run, postgres } = unlistedTests();
    assert.ok(run.includes('__tests__/every-test-is-run-by-something.law.test.mjs'));
    assert.ok(!run.includes('__tests__/invite-signup-reaches-the-club-join.law.test.mjs'), 'already listed, would run twice');
    // Raising this number means writing a test nothing runs: give it a workflow step.
    assert.ok(postgres.length <= 6, `${postgres.length} PostgreSQL tests are run by nothing: ${postgres.join(', ')}`);
});
