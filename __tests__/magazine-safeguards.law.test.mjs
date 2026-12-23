/**
 * Magazine safeguards (Dan, 2026-12-22).
 *
 *   SAFE 1  A daily refresh that did not do its work is a failed run (HTTP 500,
 *           recorded), and a GitHub failure is reported, never read as
 *           "nothing shipped".
 *   SAFE 2  The missed-update alert pages the owner when the daily refresh
 *           goes stale or fails, and when the month just ended is not online
 *           after 10 AM Central on the 1st; it closes itself when fixed.
 *   SAFE 3  The watch runs inside the Vercel critical pager, before the scan
 *           that delivers pages, and both jobs record every run.
 *
 * Why it broke: both jobs ran on Hetzner, answered 200 whatever happened and
 * wrote no run record, so no detector could see a missed or failed run.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(REPO, rel), 'utf8');
const MIN = 60 * 1000;

function fakeDb({ health = [], issue = null, open = [] } = {}) {
    const db = { pages: new Map(), health: new Map(health.map((r) => [r.cron_name, { ...r }])) };
    db.from = (table) => {
        const q = { table, filters: [] };
        const chain = {
            select() { return chain; },
            eq(col, val) { q.filters.push([col, val]); return chain; },
            in() { return chain; },
            limit() { return chain; },
            async maybeSingle() {
                const name = q.filters.find(([c]) => c === 'cron_name')?.[1];
                return { data: db.health.get(name) || null, error: null };
            },
            upsert(row) {
                if (table === 'sp_critical_pages') { if (!db.pages.has(row.dedupe_key)) db.pages.set(row.dedupe_key, row); }
                if (table === 'cron_health_log') db.health.set(row.cron_name, row);
                return Promise.resolve({ error: null });
            },
            then(resolve) {
                if (table === 'cron_health_log') return resolve({ data: [...db.health.values()], error: null });
                if (table === 'magazine_issues') return resolve({ data: issue ? [issue] : [], error: null });
                if (table === 'operational_alert_events') return resolve({ data: open, error: null });
                return resolve({ data: [], error: null });
            },
        };
        return chain;
    };
    return db;
}

test('SAFE 1: a refresh that did not do its work is a failure, and GitHub failures are reported', async () => {
    const W = await import('../src/lib/magazine/magazineWatchdog.mjs');
    assert.equal(W.dailyRefreshFailure({ featureWire: { errors: [] }, liveDraft: { reason: '' } }), '');
    assert.equal(W.dailyRefreshFailure({ featureWire: { errors: [] }, liveDraft: { reason: 'left alone: review' } }), '', 'a month in review is left alone on purpose');
    assert.match(W.dailyRefreshFailure({ featureWire: { errors: ['writer key missing'] }, liveDraft: {} }), /writer key missing/);
    assert.match(W.dailyRefreshFailure({ featureWire: { errors: [] }, liveDraft: { reason: 'rebuild failed: boom' } }), /rebuild failed/);
    assert.match(W.dailyRefreshFailure({ featureWire: { errors: [] }, ownWords: { errors: ['writer key missing'] }, liveDraft: {} }), /own words: writer key missing/, 'a stalled own-words desk is a failed refresh');
    assert.equal(W.monthlyReleaseFailure({ published: true }), '');
    assert.match(W.monthlyReleaseFailure({ blockedByQualityGate: true, qualityGate: { passed: false, blocking: [{ code: 'cover_art', message: 'Cover has no photo' }] } }), /quality gate \(1 blocking: Cover has no photo\)/);
    assert.match(W.monthlyReleaseFailure({ editorialLocked: true }), /locked/);

    const F = await import('../src/lib/magazine/featureWire.mjs');
    const errors = [];
    const prs = await F.fetchMergedPullRequests({
        owner: 'o', repo: 'r', key: 'r', sinceDay: '2026-12-20', errors,
        fetchImpl: async () => ({ ok: false, status: 401, json: async () => ({}) }),
    });
    assert.deepEqual(prs, []);
    assert.deepEqual(errors, ['github o/r: http 401'], 'a broken token is reported, not read as nothing shipped');
    assert.match(read('src/lib/magazine/featureWire.mjs'), /fetchMergedPullRequests\(\{ \.\.\.live, sinceDay: since, token, fetchImpl, errors: summary\.errors \}\)/);

    const api = read('pages/api/news/magazine.js');
    assert.match(api, /res\.status\(failure \? 500 : 200\)\.json\(\{ success: !failure, action: 'daily_refresh'/);
    assert.match(api, /recordMagazineRun\(sb, DAILY_JOB, \{ failure, startedMs(?:, meta: wireClean \? \{ feature_wire_ok_at: new Date\(\)\.toISOString\(\) \} : \{\})? \}\)/);
    assert.match(api, /recordMagazineRun\(sb, RELEASE_JOB, \{ failure: monthlyReleaseFailure\(released\), startedMs \}\)/);
    assert.equal((api.match(/recordMagazineRun\(sb, (DAILY|RELEASE)_JOB, \{ failure: `threw:/g) || []).length, 2, 'a thrown run is recorded too');
});

test('SAFE 2: the daily refresh going stale or failing pages the owner once per step and closes itself', async () => {
    const W = await import('../src/lib/magazine/magazineWatchdog.mjs');
    const from = Date.parse(W.MAGAZINE_WATCH_FROM);
    assert.deepEqual(W.magazineWatchConditions({ daily: null, release: null, releasedIssue: null, nowMs: from - 60 * MIN }), [], 'nothing to miss before the first run');
    assert.deepEqual(W.magazineWatchConditions({ daily: null, release: null, releasedIssue: null, nowMs: from + 13 * 60 * MIN }), [], 'within 13.5 hours of the first run');
    const stale = W.magazineWatchConditions({ daily: null, release: null, releasedIssue: null, nowMs: from + 14 * 60 * MIN });
    assert.deepEqual(stale.map((c) => c.rule), ['magazine_daily_stale']);

    const ok = { cron_name: W.DAILY_JOB, last_run_at: new Date(from + 24 * 60 * MIN).toISOString(), last_status: 'success', metadata: { last_success_at: new Date(from + 24 * 60 * MIN).toISOString() } };
    assert.deepEqual(W.magazineWatchConditions({ daily: ok, nowMs: from + 30 * 60 * MIN }), []);
    const failed = { ...ok, last_run_at: new Date(from + 36 * 60 * MIN).toISOString(), last_status: 'error', error_message: 'feature wire: github o/r: http 401' };
    const f = W.magazineWatchConditions({ daily: failed, nowMs: from + 37 * 60 * MIN });
    assert.deepEqual(f.map((c) => c.rule), ['magazine_daily_failed']);
    assert.match(f[0].title, /http 401/);

    const db = fakeDb({ health: [failed] });
    let recorded = [];
    const out = await W.watchMagazine(db, { nowMs: from + 37 * 60 * MIN, record: async (ev) => { recorded = ev; } });
    assert.deepEqual(out.conditions, ['magazine_daily_failed']);
    assert.equal(db.pages.size, 1, 'one page row: email and text');
    assert.deepEqual(recorded.map((e) => [e.alertname, e.status, e.severity]), [['MagazineUpdateMissed', 'firing', 'critical']]);
    // Five minutes later: same page, no new alert.
    const db2 = fakeDb({ health: [failed], open: [{ id: 9, payload: { subject: 'daily-refresh-failed' } }] });
    await W.watchMagazine(db2, { nowMs: from + 42 * 60 * MIN, record: async (ev) => { recorded = ev; } });
    // Fixed: the alert closes.
    const db3 = fakeDb({ health: [ok], open: [{ id: 9, payload: { subject: 'daily-refresh-failed' } }] });
    recorded = [];
    await W.watchMagazine(db3, { nowMs: from + 30 * 60 * MIN, record: async (ev) => { recorded = ev; } });
    assert.deepEqual(recorded.map((e) => [e.status, e.payload.resolves_event_ids]), [['resolved', [9]]]);
});

test('SAFE 2: a failed refresh that goes stale is not a recovery; one clean refresh closes both alerts', async () => {
    const W = await import('../src/lib/magazine/magazineWatchdog.mjs');
    const from = Date.parse(W.MAGAZINE_WATCH_FROM);
    // Alert 462783, 2026-12-23: the runs at 0 and 12 hours failed, then the watch crossed 13.5 hours.
    const failed = { cron_name: W.DAILY_JOB, last_run_at: new Date(from + 12 * 60 * MIN).toISOString(), last_status: 'error', error_message: 'writer answered 400', metadata: {} };
    const firstOpen = [{ id: 9, payload: { subject: 'daily-refresh-failed' } }];
    let recorded = [];
    const record = async (ev) => { recorded = ev; };
    await W.watchMagazine(fakeDb({ health: [failed], open: firstOpen }), { nowMs: from + 811 * MIN, record });
    assert.deepEqual(recorded.map((e) => [e.payload.subject, e.status]), [['daily-refresh-stale', 'firing']], 'nothing is reported as back on schedule');

    const bothOpen = [...firstOpen, { id: 10, payload: { subject: 'daily-refresh-stale' } }];
    recorded = [];
    await W.watchMagazine(fakeDb({ health: [failed], open: bothOpen }), { nowMs: from + 816 * MIN, record });
    assert.deepEqual(recorded, [], 'both stay open while the refresh keeps failing');

    const at = new Date(from + 24 * 60 * MIN).toISOString();
    const ok = { cron_name: W.DAILY_JOB, last_run_at: at, last_status: 'success', metadata: { last_success_at: at } };
    await W.watchMagazine(fakeDb({ health: [ok], open: bothOpen }), { nowMs: from + 25 * 60 * MIN, record });
    assert.deepEqual(recorded.map((e) => [e.status, e.payload.resolves_event_ids]), [['resolved', [9]], ['resolved', [10]]]);
});

test('SAFE 2: the month just ended must be online after 10 AM Central on the 1st', async () => {
    const W = await import('../src/lib/magazine/magazineWatchdog.mjs');
    const daily = { cron_name: W.DAILY_JOB, last_status: 'success', metadata: { last_success_at: '2027-01-01T11:20:00Z' } };
    const at = (iso) => Date.parse(iso);
    const releaseOnly = (args) => W.magazineWatchConditions(args).filter((c) => c.rule === 'magazine_release_missing');
    assert.deepEqual(W.magazineWatchConditions({ daily, release: null, releasedIssue: { status: 'accumulating' }, nowMs: at('2027-01-01T15:30:00Z') }), [], 'before the grace hour');
    const missing = W.magazineWatchConditions({ daily, release: null, releasedIssue: { status: 'accumulating' }, nowMs: at('2027-01-01T16:05:00Z') });
    assert.deepEqual(missing.map((c) => [c.rule, c.detail.issue_period]), [['magazine_release_missing', '2026-12']]);
    assert.match(missing[0].title, /December 2026 magazine is not released yet: the release did not run/);
    const held = releaseOnly({
        daily, release: { last_run_at: '2027-01-01T15:00:40Z', error_message: 'held by the quality gate (2 blocking: cover_art)' },
        releasedIssue: { status: 'review' }, nowMs: at('2027-01-02T09:00:00Z'),
    });
    assert.match(held[0].title, /held by the quality gate/);
    assert.notEqual(held[0].dedupe_key, missing[0].dedupe_key, 'one page a day while it is not online');
    assert.deepEqual(W.magazineWatchConditions({ daily, releasedIssue: { status: 'published' }, nowMs: at('2027-01-01T16:05:00Z') }), []);
    assert.deepEqual(W.magazineWatchConditions({ daily: { ...daily, metadata: { last_success_at: '2027-01-08T11:20:00Z' } }, releasedIssue: null, nowMs: at('2027-01-08T16:00:00Z') }), [], 'the release watch ends after the 7th');
});

test('SAFE 3: the watch runs on Vercel in the critical pager, before the scan that delivers pages', () => {
    const pager = read('pages/api/cron/critical-pager.js');
    assert.match(pager, /magazine = await watchMagazine\(sb\)/);
    assert.ok(pager.indexOf('watchMagazine(sb)') < pager.indexOf("rpc('fn_sp_critical_scan')"), 'page rows exist before the scan');
    assert.match(pager, /!magazine\.error/, 'a watch that cannot read is a failed pager run');
    const dispatcher = read('scripts/openclaw-cron-dispatcher.py');
    assert.match(dispatcher, /\/api\/news\/magazine\?action=daily_refresh/);
    assert.match(dispatcher, /\/api\/news\/magazine\?action=monthly_release/);
});

// SAFE 4 (Dan, 2026-12-22): every automatic write-up is matched against what
// players can really see. Why it was needed: the writer read only pull
// request text, its path was checked against a pattern, and its prompt said
// "Use /hub when unsure", so a note could announce a staff page, a hidden
// change or a page that does not exist.
test('SAFE 4: a write-up names only a page players can see, changed by its own pull requests, and live today', async () => {
    const W = await import('../src/lib/magazine/featureWire.mjs');
    assert.deepEqual(W.playerSurfaces(['pages/hub/trivia/index.js', 'src/components/trivia/Board.js', '__tests__/trivia.test.mjs'], 'smarter-poker-world-hub'), { touchesUi: true, routes: ['/hub/trivia'] });
    assert.deepEqual(W.playerSurfaces(['pages/api/trivia/start.js', 'src/lib/trivia/engine.mjs', 'docs/trivia.md', 'supabase/migrations/1.sql'], 'smarter-poker-world-hub'), { touchesUi: false, routes: [] }, 'jobs, APIs, libraries and docs are not something a player sees');
    assert.deepEqual(W.playerSurfaces(['pages/hub/admin/magazine.js', 'pages/horses/index.js', 'src/components/admin/Panel.js'], 'smarter-poker-world-hub'), { touchesUi: false, routes: [] }, 'staff and simulated-player screens are not either');
    assert.deepEqual(W.playerSurfaces(['pages/hub/club/[id].js'], 'smarter-poker-world-hub').routes, [], 'a page with a placeholder is not a link');
    assert.equal(W.playerSurfaces(['src/components/Lobby.tsx'], 'smarter-poker-club-arena').touchesUi, true);
    for (const p of ['/admin/x', '/hub/admin', '/horses', '/commander/floor', '/api/news', '/hub/godmode', '/hub/reliability/x']) assert.equal(W.isInternalPath(p), true, p);
    for (const p of ['/hub', '/hub/trivia', '/hub/commander', '/hub/club-arena']) assert.equal(W.isInternalPath(p), false, p);
    for (const [area, route] of Object.entries(W.AREA_HOME_ROUTES)) {
        assert.ok(W.RELEASE_NOTE_AREAS.includes(area), `${area} is an area`);
        assert.equal(W.isInternalPath(route), false, `${route} is a player page`);
    }
    for (const area of W.RELEASE_NOTE_AREAS) assert.ok(W.AREA_HOME_ROUTES[area], `${area} has a home route`);

    const note = (path, number) => ({
        title: `Play Trivia From Anywhere Now ${number}`,
        summary: 'Players can now start a trivia match from any page on Smarter.Poker and invite a friend in one tap, with the score shown live as the questions arrive.',
        writeup: Array(70).fill('word').join(' '),
        area: 'Trivia',
        path,
        prs: [{ repo: 'smarter-poker-world-hub', number }],
    });
    const fetchImpl = async (url, opts = {}) => {
        const u = String(url);
        if (u.startsWith('https://api.github.com/search/')) {
            return { ok: true, json: async () => ({ items: [1, 2, 3, 4, 5].map((n) => ({ number: n, title: `Trivia feature ${n}`, body: '', user: { login: 'Smarter-Poker' }, labels: [], pull_request: { merged_at: '2026-12-21T10:00:00Z' } })) }) };
        }
        const files = { 1: ['pages/hub/trivia/index.js'], 2: ['src/lib/trivia/engine.mjs'], 3: ['pages/hub/trivia/index.js'], 4: ['pages/hub/trivia/index.js'], 5: ['pages/hub/trivia/arena.js'] };
        const m = /\/pulls\/(\d+)\/files/.exec(u);
        if (m) return { ok: true, json: async () => files[m[1]].map((filename) => ({ filename })) };
        if (u === 'https://api.anthropic.com/v1/messages') {
            const sent = JSON.parse(opts.body);
            assert.doesNotMatch(sent.messages[0].content, /"number":2,/, 'a change players cannot see never reaches the writer');
            assert.match(sent.messages[0].content, /"pages":\["\/hub\/trivia"\]/, 'the writer is told which player pages changed');
            assert.doesNotMatch(sent.system, /Use \/hub when unsure/);
            return { ok: true, json: async () => ({ content: [{ type: 'text', text: JSON.stringify({ notes: [note('/hub/trivia', 1), note('/hub/admin/trivia', 3), note('/hub/trivia/arena', 4), note('/hub/trivia/arena', 5)] }) }] }) };
        }
        throw new Error(`unexpected fetch ${u}`);
    };
    const sb = { from: () => ({ select: () => ({ eq: () => ({ in: () => ({ limit: async () => ({ data: [] }) }) }) }) }) };
    let banked = [];
    const checked = [];
    const summary = await W.runFeatureWire(sb, {
        now: new Date('2026-12-22T12:00:00Z'),
        repos: [W.FEATURE_WIRE_REPOS[0]],
        token: 't',
        apiKey: 'k',
        fetchImpl,
        liveCheck: async (url) => { checked.push(url); return !url.endsWith('/arena'); },
        upsert: async (_sb, rows) => { banked = rows; return { upsertedCount: rows.length }; },
    });
    assert.equal(summary.unseen, 1, 'pull request 2 changed nothing a player sees');
    assert.equal(summary.offPage, 2, 'a staff page, and a page the note\u2019s own pull request did not change, are refused');
    assert.equal(summary.notLive, 1, 'a page that does not answer on the live site is held back');
    assert.deepEqual(banked.map((r) => r.metadata_json.path), ['/hub/trivia']);
    assert.deepEqual(checked, ['https://smarter.poker/hub/trivia', 'https://smarter.poker/hub/trivia/arena']);
});
