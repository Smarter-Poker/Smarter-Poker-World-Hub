import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// 2026-12-24: 12 verified December players were owed 25 chips and no owner knew.
// The hourly signup job asks the database to name them. A failure is reported in
// the run and never stops the reminders and payouts that follow it.
const job = readFileSync(new URL('../pages/api/cron/signup-welcome-back.js', import.meta.url), 'utf8');

test('the hourly job names owed players to the owner, and a failure stays its own', () => {
    assert.match(job, /try \{\s*const \{ data: named, error: namedErr \} = await sb\.rpc\('fn_tell_owners_about_owed_signup_chips'\);\s*if \(namedErr\) throw namedErr;/);
    assert.match(job, /catch \(e\) \{\s*owedChipsNotice = \{ error:/);
    assert.equal(job.match(/owedChipsNotice, funnelReconcile/g).length, 2);
});
