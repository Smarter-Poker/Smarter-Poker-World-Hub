/**
 * Release-day phone alert for a new magazine issue (built 2026-12-23; Dan has
 * NOT approved the first real alert). Laws:
 *
 *   PUSH LAW 1  the switch defaults OFF: unset or anything but "on" sends
 *               nothing, reads nothing, claims nothing
 *   PUSH LAW 2  only real members with an active push device who allow this
 *               notification: Mute All, Push Off, the type switch, a running
 *               snooze, the phone-only switch and legacy opt-outs all refuse;
 *               a failed preference read sends to no one
 *   PUSH LAW 3  at most once per issue: claimed before the push row, only
 *               rows the claim created are pushed
 *   PUSH LAW 4  the dry run returns who and the exact words, and never writes
 *   PUSH LAW 5  the publish path keeps every bell row in-app only unless the
 *               plan returns the player, and the code says Dan has not approved
 *   PUSH LAW 6  the claims table is service-role only with RLS on
 *
 * No test here sends anything: every database is a fake in memory.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const ROOT = process.env.REPO_ROOT || process.cwd();
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');
const rp = await import('../src/lib/magazine/magazineReleasePush.mjs');

const NOW = Date.parse('2027-01-01T15:00:00Z'); // 9 AM Central on release day
const U = (n) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** A fake Supabase client over in-memory tables. Records every write. */
function fakeDb({ devices = [], prefs = [], legacy = [], claims = [], failPrefs = false, failClaimInsert = false } = {}) {
    const tables = {
        push_subscriptions: devices.map((d) => ({ is_active: true, ...d })),
        notification_preferences: prefs,
        user_notification_preferences: legacy,
        magazine_release_push_claims: claims.map((c) => ({ ...c })),
    };
    const writes = [];
    const reads = [];
    function builder(table) {
        const filters = [];
        let op = 'select';
        let payload = null;
        let opts = {};
        const q = {
            select() { return q; },
            in(col, vals) { filters.push((r) => vals.includes(r[col])); return q; },
            eq(col, val) { filters.push((r) => r[col] === val); return q; },
            limit() { return q; },
            upsert(rows, o) { op = 'upsert'; payload = rows; opts = o || {}; return q; },
            insert(rows) { op = 'insert'; payload = rows; return q; },
            then(resolve, reject) {
                try {
                    if (op === 'select') {
                        reads.push(table);
                        if (failPrefs && (table === 'notification_preferences' || table === 'user_notification_preferences')) {
                            return resolve({ data: null, error: { message: 'down' } });
                        }
                        const rows = (tables[table] || []).filter((r) => filters.every((f) => f(r)));
                        return resolve({ data: rows, error: null });
                    }
                    writes.push({ table, op, payload, opts });
                    if (failClaimInsert) return resolve({ data: null, error: { message: 'refused' } });
                    const inserted = [];
                    for (const row of payload) {
                        const exists = tables[table].some((r) => r.issue_period === row.issue_period && r.user_id === row.user_id);
                        if (exists && opts.ignoreDuplicates) continue;
                        tables[table].push(row);
                        inserted.push({ user_id: row.user_id });
                    }
                    return resolve({ data: inserted, error: null });
                } catch (e) {
                    return reject(e);
                }
            },
        };
        return q;
    }
    return { from: (t) => builder(t), tables, writes, reads };
}

const ON = { MAGAZINE_RELEASE_PUSH: 'on' };

test('PUSH LAW 1: the switch defaults OFF and an off switch touches nothing', async () => {
    for (const env of [{}, { MAGAZINE_RELEASE_PUSH: '' }, { MAGAZINE_RELEASE_PUSH: 'true' }, { MAGAZINE_RELEASE_PUSH: '1' }, { MAGAZINE_RELEASE_PUSH: 'ON ' + 'x' }, { MAGAZINE_RELEASE_PUSH: 'yes' }]) {
        assert.equal(rp.releasePushSwitchOn(env), false, JSON.stringify(env));
        const db = fakeDb({ devices: [{ user_id: U(1) }] });
        const plan = await rp.planMagazineReleasePush(db, { issuePeriod: '2027-01', members: [U(1)], env, now: NOW });
        assert.equal(plan.switchOn, false);
        assert.equal(plan.pushUserIds.size, 0);
        assert.equal(db.writes.length, 0, 'claims nothing');
        assert.equal(db.reads.length, 0, 'reads nothing');
    }
    assert.equal(rp.releasePushSwitchOn(ON), true);
    assert.equal(rp.releasePushSwitchOn({ MAGAZINE_RELEASE_PUSH: ' on ' }), true);
    // Not set in any committed config.
    for (const f of ['vercel.json', 'next.config.js', '.env.example']) {
        let src = '';
        try { src = read(f); } catch { src = ''; }
        assert.doesNotMatch(src, /MAGAZINE_RELEASE_PUSH\s*[=:]\s*["']?on/i, f);
    }
    assert.equal(rp.MAGAZINE_RELEASE_PUSH_APPROVED_BY_DAN, false);
});

test('PUSH LAW 2: only members with a device who allow this notification', async () => {
    const members = [
        { id: U(1), username: 'reader_one' }, // allowed, no prefs row (default on)
        { id: U(2), username: 'reader_two' }, // no device
        { id: U(3), username: 'muted_all' },
        { id: U(4), username: 'push_off' },
        { id: U(5), username: 'type_off' },
        { id: U(6), username: 'phone_off' },
        { id: U(7), username: 'snoozed' },
        { id: U(8), username: 'horse', is_horse: true },
        { id: '00000000-0000-0000-0000-000000000009', username: 'fixture' },
        { id: U(10), username: 'codex-probe' },
        { id: U(11), username: 'expired_snooze' },
        { id: U(12), username: 'other_type_off' },
        { id: U(13), username: 'quiet_hours' },
    ];
    const deviceIds = [1, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13].map(U).concat('00000000-0000-0000-0000-000000000009');
    const future = new Date(NOW + 86_400_000).toISOString();
    const past = new Date(NOW - 86_400_000).toISOString();
    const db = fakeDb({
        devices: [...deviceIds.map((user_id) => ({ user_id })), { user_id: U(2), is_active: false }],
        prefs: [
            { user_id: U(3), mute_all: true },
            { user_id: U(4), push_enabled: false },
            { user_id: U(5), push_type_prefs: { system: false } },
            { user_id: U(6), push_type_prefs: { 'phone:system': false } },
            { user_id: U(7), push_type_prefs: { system: future } },
            { user_id: U(11), push_type_prefs: { system: past } },
            { user_id: U(12), push_type_prefs: { like: false, comment: false } },
            { user_id: U(13), quiet_hours_start: 0, quiet_hours_end: 23, quiet_hours_tz: 'America/Chicago' },
        ],
    });
    const dry = await rp.dryRunMagazineReleasePush(db, { issuePeriod: '2027-01', members, env: {}, now: NOW });
    assert.deepEqual(dry.recipients.sort(), [U(1), U(11), U(12), U(13)].sort());
    assert.equal(dry.wouldSend, 4);
    assert.equal(dry.skipped.no_push_device, 1);
    assert.equal(dry.skipped.not_a_member, 3);
    assert.equal(dry.skipped.mute_all, 1);
    assert.equal(dry.skipped.push_disabled, 1);
    assert.equal(dry.skipped.type_disabled, 2, 'the type switch and a running snooze');
    assert.equal(dry.skipped.phone_disabled, 1);

    // A failed preference read sends to no one.
    const down = fakeDb({ devices: [{ user_id: U(1) }], failPrefs: true });
    const plan = await rp.planMagazineReleasePush(down, { issuePeriod: '2027-01', members: [U(1)], env: ON, now: NOW });
    assert.equal(plan.pushUserIds.size, 0);
    assert.equal(down.writes.length, 0);
    const pure = rp.selectReleasePushRecipients({ members: [U(1)], activeDeviceUserIds: new Set([U(1)]), gateContext: new Map([[U(1), { prefs: null, legacy: null, unavailable: true }]]) });
    assert.deepEqual(pure.recipients, []);
    // The row's switch is the one the settings page gives this type.
    const prefsSrc = read('src/lib/push/push-prefs.js');
    assert.match(prefsSrc, new RegExp(`${rp.MAGAZINE_RELEASE_PUSH_EVENT}: 'system'`));
});

test('PUSH LAW 3: at most once per issue', async () => {
    const db = fakeDb({ devices: [{ user_id: U(1) }, { user_id: U(2) }], claims: [{ issue_period: '2027-01', user_id: U(2) }] });
    const first = await rp.planMagazineReleasePush(db, { issuePeriod: '2027-01', members: [U(1), U(2)], env: ON, now: NOW });
    assert.deepEqual([...first.pushUserIds], [U(1)], 'the player already claimed for this issue is skipped');
    assert.equal(db.writes.length, 1);
    assert.equal(db.writes[0].table, 'magazine_release_push_claims');
    assert.equal(db.writes[0].opts.onConflict, 'issue_period,user_id');
    assert.equal(db.writes[0].opts.ignoreDuplicates, true);

    const second = await rp.planMagazineReleasePush(db, { issuePeriod: '2027-01', members: [U(1), U(2)], env: ON, now: NOW });
    assert.equal(second.pushUserIds.size, 0, 'a second publish pushes no one');

    // Two runs racing: the claim, not the earlier read, decides.
    const race = fakeDb({ devices: [{ user_id: U(3) }] });
    const [a, b] = await Promise.all([
        rp.planMagazineReleasePush(race, { issuePeriod: '2027-02', members: [U(3)], env: ON, now: NOW }),
        rp.planMagazineReleasePush(race, { issuePeriod: '2027-02', members: [U(3)], env: ON, now: NOW }),
    ]);
    assert.equal(a.pushUserIds.size + b.pushUserIds.size, 1);

    // A new issue is a new claim.
    const next = await rp.planMagazineReleasePush(db, { issuePeriod: '2027-02', members: [U(1)], env: ON, now: NOW });
    assert.deepEqual([...next.pushUserIds], [U(1)]);

    // A refused claim pushes no one.
    const refused = fakeDb({ devices: [{ user_id: U(1) }], failClaimInsert: true });
    const r = await rp.planMagazineReleasePush(refused, { issuePeriod: '2027-01', members: [U(1)], env: ON, now: NOW });
    assert.equal(r.pushUserIds.size, 0);
    // A bad period claims nothing.
    const bad = await rp.planMagazineReleasePush(fakeDb({ devices: [{ user_id: U(1) }] }), { issuePeriod: '2027-13', members: [U(1)], env: ON, now: NOW });
    assert.equal(bad.pushUserIds.size, 0);
});

test('PUSH LAW 4: the dry run returns who and the exact words, and never writes', async () => {
    const db = fakeDb({ devices: [{ user_id: U(1) }] });
    for (const env of [{}, ON]) {
        const dry = await rp.dryRunMagazineReleasePush(db, { issuePeriod: '2027-01', slug: '2027-01', members: [U(1)], env, now: NOW });
        assert.equal(dry.dryRun, true);
        assert.equal(dry.sent, 0);
        assert.deepEqual(dry.recipients, [U(1)]);
        assert.deepEqual(dry.text, { title: 'The January 2027 Issue Is Out', body: 'Tap To Read It On Smarter.Poker.', url: '/hub/magazine/2027-01' });
    }
    assert.equal(db.writes.length, 0);
    // Title Case, one short line, no dash, no currency sign, no emoji.
    const { title, body } = rp.releasePushText({ issuePeriod: '2026-12' });
    assert.equal(title, 'The December 2026 Issue Is Out');
    for (const line of [title, body]) {
        assert.ok(line.length <= 60, line);
        assert.doesNotMatch(line, /[\u2012-\u2015$\n]|[\u{1F300}-\u{1FAFF}]/u);
        for (const word of line.replace(/[.]$/, '').split(' ')) assert.match(word, /^[A-Z0-9]/, `${word} in "${line}"`);
    }
    // The API exposes it to administrators and the scheduler only.
    const api = read('pages/api/news/magazine.js');
    assert.match(api, /action === 'release_push_dry_run'[\s\S]{0,200}auth\.kind !== 'cron' && auth\.kind !== 'admin'/);
    assert.doesNotMatch(api.match(/export function isAllowedOperatorMagazineAction[\s\S]*?\n}\n/)[0], /release_push/);
});

test('PUSH LAW 5: publish keeps bell rows in-app unless the plan returns the player', () => {
    const api = read('pages/api/news/magazine.js');
    assert.match(api, /\.\.\.\(pushed \? \{ release_push_period: issuePeriod \} : \{ _push: 'none' \}\)/);
    assert.match(api, /const pushed = releasePushIds\.has\(uid\)/);
    assert.match(api, /if \(!wasAlreadyPublished\)[\s\S]{0,2500}planMagazineReleasePush/);
    assert.match(api, /Dan has not approved the first real alert/);
    const mod = read('src/lib/magazine/magazineReleasePush.mjs');
    assert.match(mod, /NOT APPROVED TO SEND\. Dan has NOT approved the first real alert yet\./);
    // The module never writes a notification or an outbox row itself.
    assert.doesNotMatch(mod, /from\('notifications'\)|push_outbox'\)|sendPush|webpush|onesignal/i);
});

test('PUSH LAW 6: the claims table is service-role only with RLS on', () => {
    const dir = path.join(ROOT, 'supabase/migrations');
    const file = readdirSync(dir).find((f) => /_magazine_release_push_claims\.sql$/.test(f));
    assert.ok(file, 'the migration is in the repo');
    const sql = readFileSync(path.join(dir, file), 'utf8');
    assert.match(sql, /PRIMARY KEY \(issue_period, user_id\)/);
    assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
    assert.match(sql, /REVOKE ALL ON TABLE public\.magazine_release_push_claims FROM PUBLIC, anon, authenticated;/);
    assert.match(sql, /GRANT SELECT, INSERT ON TABLE public\.magazine_release_push_claims TO service_role;/);
    assert.doesNotMatch(sql, /CREATE POLICY/);
});
