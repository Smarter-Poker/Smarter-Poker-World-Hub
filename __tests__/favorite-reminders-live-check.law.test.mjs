// Favorite Tournament Reminders are checked on production every four hours, and the
// check has three outcomes that are never folded together: pass, fail, could-not-tell.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { decide, readReport, issueText, EXIT, REPORT_DAYS } from '../scripts/ci/favorite-reminders-live.mjs';

const day = (over = {}) => ({ day: '2026-12-31', editions_told: 4, players: 9, pushes_queued: 9, pushes_sent: 9,
    pushes_skipped: 0, pushes_failed: 0, pushes_waiting: 0, bell_only: 0, skipped_by_player: 0, told_unregistered: 5,
    registered_after: 2, change_notices: 0, queued_late: 0, skip_reasons: {}, ...over });
const report = (over = {}) => ({ generated_at: '2026-12-31T20:00:00Z', days: [day(), day({ day: '2026-12-30' })],
    active_stars: 12, players_with_stars: 9, players_with_stars_and_a_device: 7, stuck_now: 0, ...over });
const answer = (status, body) => async () => ({ ok: status >= 200 && status < 300, status, json: async () => body });

test('pass: nothing stuck, failed or late, and a quiet period with no days is still a pass', () => {
    assert.deepEqual(decide({ ok: true, report: report() }), { outcome: 'pass', reasons: [] });
    assert.equal(decide({ ok: true, report: report({ days: [] }) }).outcome, 'pass');
});

test('fail: stuck now, a failed push or a late tick each fail, and each is named', () => {
    const stuck = decide({ ok: true, report: report({ stuck_now: 3 }) });
    assert.equal(stuck.outcome, 'fail');
    assert.match(stuck.reasons[0], /3 reminders are stuck now/);
    const failed = decide({ ok: true, report: report({ days: [day({ pushes_failed: 1 })] }) });
    assert.deepEqual(failed, { outcome: 'fail', reasons: ['2026-12-31: 1 reminder failed to send.'] });
    const late = decide({ ok: true, report: report({ days: [day(), day({ day: '2026-12-30', queued_late: 2 })] }) });
    assert.equal(late.outcome, 'fail');
    assert.match(late.reasons[0], /2026-12-30: 2 reminders were queued late/);
    const all = decide({ ok: true, report: report({ stuck_now: 1, days: [day({ pushes_failed: 2, queued_late: 1 })] }) });
    assert.equal(all.reasons.length, 3);
});

test('could-not-tell: an unreadable or malformed report is never a pass and never a fail', () => {
    for (const read of [null, undefined, { ok: false, why: 'x' }, { ok: true, report: null }, { ok: true, report: [] },
        { ok: true, report: { days: [] } }, { ok: true, report: { stuck_now: 0 } }, { ok: true, report: { stuck_now: '0', days: [] } },
        { ok: true, report: report({ days: [{ day: '2026-12-31' }] }) }, { ok: true, report: report({ days: [day({ queued_late: null })] }) },
        { ok: true, report: { message: 'Invalid API key' } }]) {
        assert.equal(decide(read).outcome, 'could-not-tell', JSON.stringify(read));
        assert.ok(decide(read).reasons.length > 0);
    }
});

test('the three outcomes have three exit codes, and could-not-tell is 3', () => {
    assert.deepEqual({ ...EXIT }, { pass: 0, fail: 1, 'could-not-tell': 3 });
    assert.equal(new Set(Object.values(EXIT)).size, 3);
});

test('reading: a missing function, a refusal, no key and no network are each could-not-tell', async () => {
    const missing = await readReport({ key: 'k', fetchImpl: answer(404, { code: 'PGRST202', message: 'Could not find the function' }) });
    assert.equal(missing.ok, false);
    assert.match(missing.why, /not installed/);
    assert.equal(decide(missing).outcome, 'could-not-tell');
    const refused = await readReport({ key: 'k', fetchImpl: answer(401, { message: 'Invalid API key' }) });
    assert.match(refused.why, /refused the report \(HTTP 401\)/);
    assert.equal(decide(refused).outcome, 'could-not-tell');
    const noKey = await readReport({ key: '  ', fetchImpl: () => { throw new Error('must not be called'); } });
    assert.equal(decide(noKey).outcome, 'could-not-tell');
    const down = await readReport({ key: 'k', fetchImpl: async () => { throw new TypeError('fetch failed'); } });
    assert.match(down.why, /could not be reached/);
    assert.equal(decide(down).outcome, 'could-not-tell');
    const notJson = await readReport({ key: 'k', fetchImpl: async () => ({ ok: true, status: 200, json: async () => { throw new Error('html'); } }) });
    assert.equal(decide(notJson).outcome, 'could-not-tell');
});

test('reading: it asks for the last two days with the service credential and returns the report', async () => {
    let seen;
    const read = await readReport({ key: 'k', fetchImpl: async (url, init) => { seen = { url, init }; return answer(200, report())(); } });
    assert.equal(read.ok, true);
    assert.equal(decide(read).outcome, 'pass');
    assert.match(seen.url, /\/rest\/v1\/rpc\/fn_tournament_favorite_reminder_report$/);
    assert.deepEqual(JSON.parse(seen.init.body), { p_days: REPORT_DAYS });
    assert.equal(REPORT_DAYS, 2);
    assert.equal(seen.init.method, 'POST');
});

test('the issue names its outcome, and could-not-tell says it is not a pass', () => {
    assert.match(issueText({ outcome: 'fail', reasons: ['a'] }).title, /Are Failing/);
    const unknown = issueText({ outcome: 'could-not-tell', reasons: ['b'] });
    assert.match(unknown.title, /Could Not Be Checked/);
    assert.match(unknown.body, /not a pass/);
    assert.notEqual(unknown.title, issueText({ outcome: 'fail', reasons: [] }).title);
});

test('it is a job of the existing workflow, raises its own alert, and adds no schedule', () => {
    const flow = readFileSync('.github/workflows/hub-live-check.yml', 'utf8');
    assert.match(flow, /\n  favorite-reminders:\n/);
    assert.match(flow, /run: node scripts\/ci\/favorite-reminders-live\.mjs/);
    assert.match(flow, /--label favorite-reminders-live/);
    assert.equal(flow.match(/^\s*schedule:/gm).length, 1);
    assert.equal(flow.match(/- cron:/g).length, 1);
    // Only a pass closes the alert: the close step is the success() one.
    const job = flow.slice(flow.indexOf('\n  favorite-reminders:\n'), flow.indexOf('\n  player-actions:\n'));
    assert.match(job, /if: success\(\)[\s\S]*gh issue close/);
    assert.match(job, /if: failure\(\) && github\.event_name != 'workflow_dispatch'[\s\S]*gh issue (edit|create)/);
    assert.doesNotMatch(job, /continue-on-error/);
    const script = readFileSync('scripts/ci/favorite-reminders-live.mjs', 'utf8');
    assert.doesNotMatch(script, /method: '(PATCH|PUT|DELETE)'/);
    assert.match(readFileSync('CLAUDE.md', 'utf8'), /`favorite-reminders` \(2026-12-31\)/);
});
