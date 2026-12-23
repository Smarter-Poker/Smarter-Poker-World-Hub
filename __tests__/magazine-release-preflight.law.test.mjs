/**
 * Magazine release early warning (Dan, 2026-12-23).
 *
 *   PRE 1  It runs only in a month's last six days (26th to 31st of a 31-day
 *          month); outside, it records the run and reads nothing else.
 *   PRE 2  It never publishes, emails or changes the issue: its only writes
 *          are in-app admin bells (`_push: 'none'`) and its own
 *          cron_health_log row, and it runs the release's own quality gate.
 *   PRE 3  The bell names each blocking reason in plain words, how many, and
 *          what fixes it (December 2026: copied text on 12 pages because the
 *          writer is refused for a low Anthropic credit balance).
 *   PRE 4  At most one bell a day; re-announced each new day while failing;
 *          one "Back On Track" note a month after an alert; a pass is quiet.
 *   PRE 5  An issue already online is left alone.
 *   PRE 6  The route action is cron/admin only and calls nothing but the
 *          preflight; the module imports nothing that publishes or emails.
 *   PRE 7  The dispatcher entry exists, at an allowed minute, on days 23-31.
 *
 * Why it was missing: the quality gate first ran at the release itself (9 AM
 * Central on the 1st), so a draft that would be held was only discovered when
 * it was held.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');
const P = await import('../src/lib/magazine/releasePreflight.mjs');

const ADMINS = ['a1', 'a2', 'a3'];
const CREDIT_ERROR =
    'feature wire: feature wire writer answered 400 (invalid_request_error: Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credi) | own words: writer: feature wire writer answered 400 (invalid_request_error: Your credit balance is too low';

const copied12 = Array.from({ length: 12 }, (_, i) => ({ pageNumber: 10 + i, code: 'copied_text', message: `Page ${10 + i} prints an outlet's own words.` }));
const gate = (blocking) => () => ({ passed: blocking.length === 0, blocking, warnings: [] });

/** A Supabase stand-in that records every call by table and operation. */
function fakeDb({ issue = { id: 'i12', issue_period: '2026-12', status: 'accumulating', manifest_json: { issuePeriod: '2026-12', pages: [], meta: {} } }, dailyError = CREDIT_ERROR } = {}) {
    const db = {
        calls: [],
        health: new Map([['magazine-daily-refresh', { cron_name: 'magazine-daily-refresh', last_status: dailyError ? 'error' : 'success', error_message: dailyError || null, metadata: {} }]]),
        bells: [],
        issue,
    };
    db.from = (table) => {
        const q = { table, op: 'select', filters: [] };
        const chain = {
            select() { return chain; },
            eq(col, val) { q.filters.push([col, val]); return chain; },
            in(col, val) { q.filters.push([col, val]); return chain; },
            limit() { return chain; },
            order() { return chain; },
            async maybeSingle() {
                db.calls.push({ table, op: 'select' });
                const name = q.filters.find(([c]) => c === 'cron_name')?.[1];
                return { data: db.health.get(name) || null, error: null };
            },
            insert(rows) { db.calls.push({ table, op: 'insert', rows }); if (table === 'notifications') db.bells.push(...rows); return Promise.resolve({ error: null }); },
            upsert(row) { db.calls.push({ table, op: 'upsert', row }); if (table === 'cron_health_log') db.health.set(row.cron_name, row); return Promise.resolve({ error: null }); },
            update(row) { db.calls.push({ table, op: 'update', row }); return chain; },
            delete() { db.calls.push({ table, op: 'delete' }); return chain; },
            then(resolve) {
                db.calls.push({ table, op: 'select' });
                if (table === 'magazine_issues') return resolve({ data: db.issue ? [db.issue] : [], error: null });
                if (table === 'profiles') {
                    const roleFilter = q.filters.find(([c]) => c === 'role');
                    return resolve({ data: roleFilter ? ADMINS.map((id) => ({ id, role: 'admin' })) : [{ id: 'a1' }], error: null });
                }
                return resolve({ data: [], error: null });
            },
        };
        return chain;
    };
    return db;
}

const at = (iso) => new Date(iso);

test('PRE 1: only the last six days of a month are the window; outside it the run is recorded and nothing else happens', async () => {
    assert.equal(P.preflightWindow(at('2026-12-25T14:38:00Z')).inWindow, false);
    assert.equal(P.preflightWindow(at('2026-12-26T14:38:00Z')).inWindow, true);
    assert.equal(P.preflightWindow(at('2026-12-31T14:38:00Z')).inWindow, true);
    assert.equal(P.preflightWindow(at('2027-01-01T14:38:00Z')).inWindow, false);
    assert.equal(P.preflightWindow(at('2026-11-24T14:38:00Z')).inWindow, false, 'a 30-day month starts on the 25th');
    assert.equal(P.preflightWindow(at('2026-11-25T14:38:00Z')).inWindow, true);
    assert.equal(P.preflightWindow(at('2027-02-22T14:38:00Z')).inWindow, false);
    assert.equal(P.preflightWindow(at('2027-02-23T14:38:00Z')).inWindow, true, 'February starts on the 23rd, the first day the dispatcher fires');
    const w = P.preflightWindow(at('2026-12-26T14:38:00Z'));
    assert.equal(w.period, '2026-12', 'the month the release on the 1st will release');
    assert.equal(w.daysToRelease, 6);
    assert.match(w.releaseLabel, /Jan 1 at 9 AM Central/);

    const db = fakeDb();
    const out = await P.runReleasePreflight(db, { now: at('2026-12-24T14:38:00Z'), adminRoles: ['admin'] }, { auditMagazineManifest: gate(copied12) });
    assert.equal(out.ran, false);
    assert.equal(out.belled, 0);
    assert.deepEqual(db.calls.filter((c) => c.table !== 'cron_health_log'), [], 'outside the window it touches only its own run record');
    assert.equal(db.health.get(P.PREFLIGHT_JOB).last_status, 'success');
});

test('PRE 2: it never publishes, emails or changes the issue; its only writes are admin bells and its run record', async () => {
    for (const audit of [gate(copied12), undefined /* the real gate */]) {
        const db = fakeDb();
        const out = await P.runReleasePreflight(db, { now: at('2026-12-26T14:38:00Z'), adminRoles: ['admin'] }, audit ? { auditMagazineManifest: audit } : {});
        assert.equal(out.passed, false);
        const writes = db.calls.filter((c) => c.op !== 'select');
        assert.ok(writes.every((c) => (c.table === 'notifications' && c.op === 'insert') || (c.table === 'cron_health_log' && c.op === 'upsert')), JSON.stringify(writes.map((w) => [w.table, w.op])));
        assert.ok(!db.calls.some((c) => c.op === 'update' || c.op === 'delete'), 'no update or delete anywhere');
        assert.ok(db.calls.filter((c) => c.table === 'magazine_issues').every((c) => c.op === 'select'), 'the issue is only read');
        assert.ok(!db.calls.some((c) => ['newsletter_campaigns', 'newsletter_sends', 'push_outbox', 'sp_critical_pages', 'operational_alert_events'].includes(c.table)), 'no email, push, page or alert-inbox table');
        assert.deepEqual(db.bells.map((b) => b.user_id).sort(), ADMINS, 'administrators only');
        for (const b of db.bells) {
            assert.equal(b.type, P.PREFLIGHT_NOTIFICATION_TYPE);
            assert.equal(b.data._push, 'none', 'in-app bell only, never a phone push');
            assert.equal(b.link, '/admin/newsletter');
        }
        assert.equal(db.issue.status, 'accumulating');
    }
    const { resolveNotificationRoute } = await import('../src/lib/notificationRoute.js');
    assert.equal(resolveNotificationRoute({ type: P.PREFLIGHT_NOTIFICATION_TYPE, data: {} }), '/admin/newsletter', 'a bell with no stored link still opens the studio');
    // The real gate is the one publishCompiledIssue runs: a draft with no pages fails on page count.
    const db = fakeDb();
    const check = await P.checkReleaseReadiness(db, { now: at('2026-12-26T14:38:00Z') });
    assert.ok(check.blocking.some((b) => b.code === 'page_count'));
    const src = read('src/lib/magazine/releasePreflight.mjs');
    assert.match(src, /import \{ auditMagazineManifest \} from '\.\/magazineQualityGate\.mjs'/);
    assert.match(read('pages/api/news/magazine.js'), /const report = auditMagazineManifest\(manifest, \{ vaultItems, now: new Date\(\) \}\)/, 'the release gate the preflight mirrors');
});

test('PRE 3: the bell names each reason in plain words, how many, and what fixes it', async () => {
    const reasons = P.explainBlocking(copied12, { writerError: CREDIT_ERROR });
    assert.equal(reasons.length, 1);
    assert.equal(reasons[0].count, 12);
    assert.equal(reasons[0].writer, 'writer_credit');
    const db = fakeDb();
    const out = await P.runReleasePreflight(db, { now: at('2026-12-26T14:38:00Z'), adminRoles: ['admin'] }, { auditMagazineManifest: gate(copied12) });
    assert.equal(out.kind, 'alert');
    assert.equal(out.belled, 3);
    const bell = db.bells[0];
    assert.equal(bell.title, 'Magazine Release At Risk: December 2026');
    assert.match(bell.message, /Copied text on 12 pages/);
    assert.match(bell.message, /pages 10, 11, 12/);
    assert.match(bell.message, /the writer is refused because the Anthropic credit balance is too low/);
    assert.match(bell.message, /Fix: add credit to the Anthropic API account/);
    assert.match(bell.message, /12 blocking problems/);
    assert.doesNotMatch(bell.message, /[\u2014\u2013]/, 'no dashes');
    assert.deepEqual(bell.data.reasons.map((r) => [r.code, r.count]), [['copied_text', 12]]);

    // Other causes get their own plain words.
    assert.equal(P.writerProblem('own words: writer key missing').kind, 'writer_key_missing');
    assert.equal(P.writerProblem('writer: feature wire writer answered 401 (authentication_error)').kind, 'writer_key_refused');
    assert.equal(P.writerProblem('writer: feature wire writer answered 529 (overloaded_error)').kind, 'writer_down');
    assert.equal(P.writerProblem('feature wire: github rate limit'), null);
    const noWriter = P.explainBlocking(copied12, { writerError: '' });
    assert.match(noWriter[0].why, /not been retold yet/);
    const mixed = P.explainBlocking([...copied12.slice(0, 2), { pageNumber: 1, code: 'cover_art', message: 'x' }, { pageNumber: 0, code: 'editorial_lock', message: 'x' }]);
    assert.deepEqual(mixed.map((r) => r.code), ['copied_text', 'cover_art', 'editorial_lock']);
    assert.ok(mixed.every((r) => r.what && r.fix));
});

test('PRE 4: one bell a day at most, again each new day while failing, one on-track note after a fix, otherwise quiet', async () => {
    const db = fakeDb();
    const failing = { auditMagazineManifest: gate(copied12) };
    const passing = { auditMagazineManifest: gate([]) };
    const run = (iso, deps) => P.runReleasePreflight(db, { now: at(iso), adminRoles: ['admin'] }, deps);

    assert.equal((await run('2026-12-26T14:38:00Z', failing)).belled, 3);
    const again = await run('2026-12-26T20:00:00Z', failing);
    assert.equal(again.belled, 0, 'a second run the same day is quiet');
    const changed = await run('2026-12-26T21:00:00Z', { auditMagazineManifest: gate(copied12.slice(0, 3)) });
    assert.equal(changed.belled, 0, 'even a changed result waits for the next day');
    assert.equal((await run('2026-12-27T14:38:00Z', failing)).belled, 3, 'a new day re-announces a draft that still fails');
    assert.equal(db.bells.length, 6);

    const fixed = await run('2026-12-28T14:38:00Z', passing);
    assert.equal(fixed.kind, 'on_track');
    assert.equal(db.bells.at(-1).title, 'Magazine Back On Track: December 2026');
    assert.equal((await run('2026-12-29T14:38:00Z', passing)).belled, 0, 'only one on-track note a month');
    assert.equal(db.bells.length, 9);
    const meta = db.health.get(P.PREFLIGHT_JOB).metadata;
    assert.equal(meta.last_passed, true);
    assert.equal(meta.on_track_period, '2026-12');

    const quiet = fakeDb();
    const out = await P.runReleasePreflight(quiet, { now: at('2026-12-26T14:38:00Z'), adminRoles: ['admin'] }, passing);
    assert.equal(out.belled, 0, 'a pass with no earlier alert is recorded quietly');
    assert.equal(quiet.bells.length, 0);
    assert.equal(quiet.health.get(P.PREFLIGHT_JOB).metadata.last_passed, true);

    // A bell that could not be written is not counted as sent, so the next run retries.
    const broken = fakeDb();
    await P.runReleasePreflight(broken, { now: at('2026-12-26T14:38:00Z'), adminRoles: ['admin'] }, { ...failing, bellAdmins: async () => 0 });
    assert.equal(broken.health.get(P.PREFLIGHT_JOB).metadata.last_alert_day, undefined);
});

test('PRE 5: an issue already online is left alone, and a missing draft is itself a reason', async () => {
    const db = fakeDb({ issue: { id: 'i12', issue_period: '2026-12', status: 'published', manifest_json: {} } });
    const out = await P.runReleasePreflight(db, { now: at('2026-12-30T14:38:00Z'), adminRoles: ['admin'] }, { auditMagazineManifest: gate(copied12) });
    assert.equal(out.alreadyPublished, true);
    assert.equal(db.bells.length, 0);
    const none = fakeDb({ issue: null });
    const missing = await P.runReleasePreflight(none, { now: at('2026-12-30T14:38:00Z'), adminRoles: ['admin'] }, {});
    assert.deepEqual(missing.reasons.map((r) => r.code), ['no_draft']);
    assert.equal(none.bells.length, 3);
});

test('PRE 6: the route action is cron or admin only and calls only the preflight; the module cannot publish or email', async () => {
    const { isAllowedOperatorMagazineAction } = await import('../pages/api/news/magazine.js');
    assert.equal(isAllowedOperatorMagazineAction({ action: 'release_preflight' }), false, 'an operator test signature is refused (403)');
    const api = read('pages/api/news/magazine.js');
    const authAt = api.indexOf('const auth = await authorizeAdminOrCron(req, sb);\n        if (!auth) {');
    const branchAt = api.indexOf("if (action === 'release_preflight') {");
    assert.ok(authAt > 0 && branchAt > authAt, 'the action sits behind the same 401 as every cron action');
    const branch = api.slice(branchAt, api.indexOf("if (action === 'monthly_draft'", branchAt));
    assert.match(branch, /auth\.kind !== 'cron' && auth\.kind !== 'admin'/);
    assert.match(branch, /runReleasePreflight\(sb, \{ adminRoles: ADMIN_ROLES \}\)/);
    assert.match(branch, /recordMagazineRun\(sb, PREFLIGHT_JOB/);
    for (const banned of ['publishCompiledIssue', 'releaseMonthlyIssue', 'draftMonthlyIssue', 'compileMonthlyMagazineIssue', 'dispatchCoverRevealBroadcast', 'sendEmail', '.update(']) {
        assert.ok(!branch.includes(banned), `the preflight branch must not call ${banned}`);
    }
    const src = read('src/lib/magazine/releasePreflight.mjs');
    for (const banned of ['resend', 'email/', 'dailyDigest', 'magazineCompiler', 'publishCompiledIssue', 'sp_critical_pages', 'push_outbox', '.delete(']) {
        assert.ok(!src.includes(banned), `the preflight module must not reference ${banned}`);
    }
    assert.ok(!/\.update\(\s*\{/.test(src), 'no row update (the only .update is the hash)');
    assert.ok(!/status:\s*'published'/.test(src), 'it never writes a published status');
});

test('PRE 7: the dispatcher fires it once a day on the 23rd to the 31st at a quiet minute', () => {
    const py = read('scripts/openclaw-cron-dispatcher.py');
    const rows = [...py.matchAll(/^\s*\('\/api\/news\/magazine\?action=release_preflight',\s*dict\(([^)]*)\)\),/gm)];
    assert.equal(rows.length, 1, 'exactly one schedule row');
    const kw = rows[0][1];
    assert.match(kw, /day='23-31'/);
    const hour = Number(kw.match(/hour=(\d+)/)?.[1]);
    const minute = Number(kw.match(/minute=(\d+)/)?.[1]);
    assert.ok(Number.isInteger(hour) && hour >= 0 && hour < 24, 'one fixed hour, so once a day');
    assert.ok(minute >= 4 && minute <= 49, 'off minutes :50 to :03');
    assert.notEqual(minute % 5, 0, 'off the every-5, 10, 15 and 30 minute jobs');
    assert.match(py, /'\/api\/news\/magazine\?action=release_preflight': 120,/, 'a timeout entry');
    // The dispatcher's first day must not be later than the earliest window start (February, 23rd).
    assert.equal(P.preflightWindow(at('2027-02-23T14:38:00Z')).firstDay, 23);
    assert.equal(P.preflightWindow(at('2028-02-23T14:38:00Z')).firstDay, 24, 'leap February starts on the 24th');
});
