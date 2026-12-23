/**
 * LAW: EVERY REFERRAL, INVITE AND SIGNUP TEST RUNS IN A REQUIRED CHECK (2026-12-22).
 *
 * every-shared-link-keeps-its-referrer pins the bug that placed agents' players
 * under the club owner. It merged with the fix and never ran again, because the
 * gate lists its tests by hand. The gate now runs them by name.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { referralSignupTests } from '../scripts/ci/run-referral-signup-tests.mjs';

const gate = readFileSync(new URL('../.github/workflows/build-safety-gate.yml', import.meta.url), 'utf8');
const job = gate.slice(gate.indexOf('\n  safety-checks:\n'), gate.indexOf('\n  notify-failure:\n'));

test('the required job runs the whole set, unconditionally', () => {
    assert.match(job, /name: Pre-Deploy Safety Checks\n/);
    const step = job.split(/\n      - /).find((s) => s.includes('run-referral-signup-tests.mjs'));
    assert.ok(step, 'the step is gone');
    assert.match(step, /\n        run: node scripts\/ci\/run-referral-signup-tests\.mjs\s*$/m);
    assert.doesNotMatch(step, /continue-on-error|\n        if:|\|\| true/);
});

test('the set is found by name and holds the laws that pin each referral bug', () => {
    const files = referralSignupTests();
    for (const name of [
        'every-shared-link-keeps-its-referrer.law.test.mjs',
        'every-referral-is-paid.law.test.mjs',
        'signup-referral-delivery.test.mjs',
        'signup-referral-binding.test.mjs',
        'club-invite-auto-attach-on-signup.law.test.mjs',
        'every-referral-test-runs-in-the-gate.law.test.mjs',
    ]) assert.ok(files.includes(name), `${name} would not run`);
});
