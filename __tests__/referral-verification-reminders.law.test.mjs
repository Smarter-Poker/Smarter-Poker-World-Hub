/**
 * LAW: A WAITING REFERRAL TELLS BOTH PEOPLE (Dan, 2026-12-22).
 *
 * "the player that needs to verify there number should receive push
 * notifications ... xyz player needs to verify there phone number before you
 * get your bonus." The database (Club Arena 20261223032411) picks who and says
 * it once; this pins that the hourly job really asks it to, in its own try, and
 * reports what happened.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const job = readFileSync(new URL('../pages/api/cron/signup-welcome-back.js', import.meta.url), 'utf8');
const dispatcher = readFileSync(new URL('../scripts/openclaw-cron-dispatcher.py', import.meta.url), 'utf8');

test('the hourly signup job sends the reminders', () => {
    assert.match(dispatcher, /\n\s*\('\/api\/cron\/signup-welcome-back',\s*dict\(minute=\d+\)\)/);
    const at = job.indexOf("sb.rpc('fn_send_referral_verification_reminders')");
    assert.ok(at > 0, 'nothing calls the reminders');
    const step = job.slice(job.lastIndexOf('let referralVerification', at), job.indexOf('\n        }\n', job.indexOf('catch', at)));
    assert.match(step, /try \{/);
    assert.match(step, /if \(tellErr\) throw tellErr;/);
    assert.match(step, /console\.error\('\[referral-verification\]'/);
});

test('a run reports them, on success and on failure', () => {
    assert.equal(job.match(/json\(\{ success: (?:true|false),[^\n]*\breferralVerification\b/g)?.length, 2);
});
