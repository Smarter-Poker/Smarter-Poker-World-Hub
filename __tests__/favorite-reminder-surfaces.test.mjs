// Favorite Tournament Reminders in World Hub: the event map, the player's options
// route and the staff report route. The database functions belong to Club Arena and
// are mocked here; "function does not exist" is its own answer everywhere.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { notificationTypePrefKeyMap, PUSH_TYPE_KEYS } from '../src/lib/push/push-prefs.js';
import {
    handleFavoriteReminderOptions, isFunctionMissing, normalizeFavoriteReminderOptions,
    FAVORITE_REMINDER_LEADS, FAVORITE_REMINDER_LEAD_LABELS,
} from '../src/lib/notifications/favoriteReminderOptions.mjs';
import {
    handleFavoriteReminderReport, summarizeFavoriteReminderReport, conversionRate, parseReportDays, isFavoriteReminderReport,
} from '../src/lib/admin/favoriteReminderReport.mjs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const USER = '11111111-1111-4111-8111-111111111111';

function response() {
    const res = { statusCode: 200, headers: {}, body: undefined, headersSent: false };
    res.setHeader = (k, v) => { res.headers[k] = v; };
    res.status = (code) => { res.statusCode = code; return res; };
    res.json = (body) => { res.body = body; res.headersSent = true; return res; };
    return res;
}
const request = (method, body, { token = 'player-token', query = {} } = {}) => ({
    method, body, query, headers: token ? { authorization: `Bearer ${token}` } : {},
});
/** A user client whose rpc answers from a table and records its calls. */
function deps(answers, { user = { id: USER } } = {}) {
    const calls = [];
    return {
        calls,
        getUser: async () => ({ user }),
        userDb: (token) => ({ rpc: async (name, args) => { calls.push({ token, name, args }); return answers[name] ?? { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } }; } }),
    };
}
const MISSING = { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.fn_my_favorite_reminder_options in the schema cache' } };

// ---- 1. the event map ------------------------------------------------------
test('a starred event that was cancelled or moved is under the favorite switch', () => {
    const map = notificationTypePrefKeyMap();
    assert.equal(map.tournament_favorite_changed, 'tournament_favorite');
    assert.equal(map.tournament_favorite_3m, 'tournament_favorite');
    assert.equal(map.tournament_favorite_registered_3m, 'tournament_starting');
    assert.ok(PUSH_TYPE_KEYS.has('tournament_favorite'));
    const snapshot = JSON.parse(read('__tests__/fixtures/fn-notification-type-pref-key.snapshot.json'));
    // At or after the migration that named the favorites: a later map keeps them.
    assert.ok(Number(snapshot.source.match(/migrations\/(\d{14})/)?.[1]) >= 20261231222015, snapshot.source);
    for (const [type, key] of [['tournament_favorite', 'tournament_favorite'], ['tournament_favorite_3m', 'tournament_favorite'],
        ['tournament_favorite_changed', 'tournament_favorite'], ['tournament_favorite_registered_3m', 'tournament_starting']]) {
        assert.equal(snapshot.map[type], key, type);
    }
});

// ---- 2. the player's options ----------------------------------------------
test('the three lead choices and their labels', () => {
    assert.deepEqual([...FAVORITE_REMINDER_LEADS], [3, 10, 30]);
    assert.deepEqual(FAVORITE_REMINDER_LEADS.map((m) => FAVORITE_REMINDER_LEAD_LABELS[m]),
        ['3 Minutes Before', '10 Minutes Before', '30 Minutes Before']);
});

test('a missing function is recognised in both spellings, and an ordinary error is not', () => {
    assert.equal(isFunctionMissing({ code: 'PGRST202' }), true);
    assert.equal(isFunctionMissing({ code: '42883', message: 'function fn_x() does not exist' }), true);
    assert.equal(isFunctionMissing({ message: 'Could not find the function public.fn_x in the schema cache' }), true);
    assert.equal(isFunctionMissing({ code: '42501', message: 'permission denied' }), false);
    assert.equal(isFunctionMissing(null), false);
});

test('only a real answer becomes options', () => {
    assert.deepEqual(normalizeFavoriteReminderOptions({ lead_minutes: 10, satellites: true, skipped: ['a', 4] }),
        { leadMinutes: 10, satellites: true, skipped: ['a'] });
    for (const bad of [null, {}, { lead_minutes: 5, satellites: true }, { lead_minutes: 3 }, { lead_minutes: 3, satellites: 'yes' }]) {
        assert.equal(normalizeFavoriteReminderOptions(bad), null);
    }
});

test('GET returns the options, read with the player\'s own token', async () => {
    const d = deps({ fn_my_favorite_reminder_options: { data: { lead_minutes: 3, satellites: false, skipped: [] }, error: null } });
    const res = response();
    await handleFavoriteReminderOptions(request('GET'), res, d);
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { available: true, options: { leadMinutes: 3, satellites: false, skipped: [] } });
    assert.deepEqual(d.calls, [{ token: 'player-token', name: 'fn_my_favorite_reminder_options', args: undefined }]);
    assert.equal(res.headers['Cache-Control'], 'private, no-store');
});

test('GET with the functions not installed says unavailable, not an error and not defaults', async () => {
    const res = response();
    await handleFavoriteReminderOptions(request('GET'), res, deps({ fn_my_favorite_reminder_options: MISSING }));
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { available: false });
});

test('GET with a database error or a malformed answer is 503, never made-up options', async () => {
    for (const answer of [{ data: null, error: { code: '57014', message: 'timeout' } }, { data: { lead_minutes: 7, satellites: true }, error: null }]) {
        const res = response();
        await handleFavoriteReminderOptions(request('GET'), res, deps({ fn_my_favorite_reminder_options: answer }));
        assert.equal(res.statusCode, 503);
        assert.equal(res.body.options, undefined);
    }
});

test('no session, or no token, is 401 and the database is not asked', async () => {
    for (const [req, d] of [[request('GET'), deps({}, { user: null })], [request('PATCH', { leadMinutes: 3, satellites: true }, { token: null }), deps({})]]) {
        const res = response();
        await handleFavoriteReminderOptions(req, res, d);
        assert.equal(res.statusCode, 401);
        assert.equal(d.calls.length, 0);
    }
});

test('PATCH saves and answers with what the database confirmed', async () => {
    const d = deps({ fn_set_my_favorite_reminder_options: { data: { lead_minutes: 30, satellites: true, skipped: [] }, error: null } });
    const res = response();
    await handleFavoriteReminderOptions(request('PATCH', { leadMinutes: 30, satellites: true }), res, d);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.ok, true);
    assert.deepEqual(res.body.options, { leadMinutes: 30, satellites: true, skipped: [] });
    assert.deepEqual(d.calls[0], { token: 'player-token', name: 'fn_set_my_favorite_reminder_options', args: { p_lead_minutes: 30, p_satellites: true } });
});

test('PATCH refuses a bad value before the database, and never trusts an identity in the body', async () => {
    for (const body of [{ leadMinutes: 5, satellites: true }, { leadMinutes: '3', satellites: true }, { leadMinutes: 3 },
        { leadMinutes: 3, satellites: 'true' }, { leadMinutes: 3, satellites: true, userId: 'someone-else' }, {}]) {
        const d = deps({});
        const res = response();
        await handleFavoriteReminderOptions(request('PATCH', body), res, d);
        assert.equal(res.statusCode, 400, JSON.stringify(body));
        assert.equal(d.calls.length, 0);
    }
});

test('a refused save is an error and is never answered as saved (CLAUDE.md 10.87)', async () => {
    const cases = [
        [{ data: null, error: { code: '22023', message: 'lead must be 3, 10 or 30' } }, 400],
        [{ data: null, error: { code: '42501', message: 'no session' } }, 401],
        [{ data: null, error: { code: '57014', message: 'timeout' } }, 503],
        [MISSING, 503],
        // No error, but the database did not answer with what was asked: unconfirmed.
        [{ data: { lead_minutes: 3, satellites: true, skipped: [] }, error: null }, 503],
        [{ data: null, error: null }, 503],
    ];
    for (const [answer, status] of cases) {
        const res = response();
        await handleFavoriteReminderOptions(request('PATCH', { leadMinutes: 10, satellites: true }), res, deps({ fn_set_my_favorite_reminder_options: answer }));
        assert.equal(res.statusCode, status, JSON.stringify(answer));
        assert.notEqual(res.body.ok, true);
    }
    const thrown = response();
    await handleFavoriteReminderOptions(request('PATCH', { leadMinutes: 10, satellites: true }), thrown,
        { getUser: async () => ({ user: { id: USER } }), userDb: () => ({ rpc: async () => { throw new Error('network'); } }) });
    assert.equal(thrown.statusCode, 503);
});

test('other methods are refused', async () => {
    const res = response();
    await handleFavoriteReminderOptions(request('DELETE'), res, deps({}));
    assert.equal(res.statusCode, 405);
});

test('the options route takes the player from the JWT and calls with the player\'s token, not the service key', () => {
    const route = read('pages/api/notifications/favorite-reminder-options.js');
    assert.match(route, /getServerUserWithFallback\(request, service\(\)\)/);
    assert.match(route, /NEXT_PUBLIC_SUPABASE_ANON_KEY/);
    assert.match(route, /Authorization: `Bearer \$\{token\}`/);
    assert.match(route, /from '\.\.\/\.\.\/\.\.\/src\/lib\/supabaseServerClient'/);
    assert.doesNotMatch(route, /@supabase\/supabase-js|req\.query/);
    assert.match(route, /applyRateLimit/);
});

// ---- 3. the staff report ---------------------------------------------------
const DAY = { day: '2026-12-30', editions_told: 6, players: 14, pushes_queued: 14, pushes_sent: 11, pushes_skipped: 2, pushes_failed: 1,
    pushes_waiting: 0, bell_only: 3, skipped_by_player: 1, told_unregistered: 8, registered_after: 2, change_notices: 1, queued_late: 0,
    skip_reasons: { quiet_hours: 1, 'type_disabled:tournament_favorite': 1, zero: 0 } };
const REPORT = { generated_at: '2026-12-31T20:00:00Z', days: [DAY, { ...DAY, day: '2026-12-31', pushes_sent: 9, pushes_failed: 0, told_unregistered: 2, registered_after: 1, queued_late: 2, skip_reasons: { quiet_hours: 4 } }],
    active_stars: 40, players_with_stars: 20, players_with_stars_and_a_device: 15, stuck_now: 0 };
const serviceDb = (answer, calls = []) => ({ rpc: async (name, args) => { calls.push({ name, args }); return answer; } });

test('the report route returns the report for the asked days', async () => {
    const calls = [];
    const res = response();
    await handleFavoriteReminderReport(request('GET', undefined, { query: { days: '14' } }), res, { db: serviceDb({ data: REPORT, error: null }, calls) });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { installed: true, days: 14, report: REPORT });
    assert.deepEqual(calls, [{ name: 'fn_tournament_favorite_reminder_report', args: { p_days: 14 } }]);
});

test('the report route: default days, bad days, a missing function, an error and a wrong method', async () => {
    assert.equal(parseReportDays(undefined), 7);
    for (const bad of ['0', '31', 'x', '2.5', '-1']) {
        const res = response();
        await handleFavoriteReminderReport(request('GET', undefined, { query: { days: bad } }), res, { db: serviceDb({ data: REPORT, error: null }) });
        assert.equal(res.statusCode, 400, bad);
    }
    const missing = response();
    await handleFavoriteReminderReport(request('GET'), missing, { db: serviceDb(MISSING) });
    assert.deepEqual([missing.statusCode, missing.body], [200, { installed: false, days: 7 }]);
    for (const answer of [{ data: null, error: { code: '42501', message: 'denied' } }, { data: { nope: true }, error: null }, { data: null, error: null }]) {
        const res = response();
        await handleFavoriteReminderReport(request('GET'), res, { db: serviceDb(answer) });
        assert.equal(res.statusCode, 503);
        assert.equal(res.body.report, undefined);
    }
    const thrown = response();
    await handleFavoriteReminderReport(request('GET'), thrown, { db: { rpc: async () => { throw new Error('down'); } } });
    assert.equal(thrown.statusCode, 503);
    const post = response();
    await handleFavoriteReminderReport(request('POST'), post, { db: serviceDb({ data: REPORT, error: null }) });
    assert.equal(post.statusCode, 405);
});

test('the report route is staff only: exported through the admin guard, with the service key', () => {
    const route = read('pages/api/admin/favorite-reminders.js');
    assert.match(route, /export default withAdminSecondFactor\(handler\);/);
    // The default guard requires the platform admin role on every method; it must not be opted out of.
    assert.doesNotMatch(route, /adminSession|machine:/);
    assert.match(route, /requireServiceRoleKey\('admin\/favorite-reminders'\)/);
    assert.match(route, /sendServiceKeyMissing/);
    assert.match(route, /applyRateLimit\(req, res, LIMITS\.read\)/);
    assert.doesNotMatch(route, /@supabase\/supabase-js/);
});

test('conversion is registered after over told unregistered, and nobody told is no rate', () => {
    assert.equal(conversionRate(2, 8), 25);
    assert.equal(conversionRate(1, 3), 33.3);
    assert.equal(conversionRate(0, 0), null);
    assert.equal(conversionRate(5, undefined), null);
});

test('the summary adds the period up, newest day first, and keeps the skip reasons', () => {
    assert.equal(isFavoriteReminderReport(REPORT), true);
    assert.equal(isFavoriteReminderReport({ days: 'x' }), false);
    const s = summarizeFavoriteReminderReport(REPORT);
    assert.deepEqual([s.playersWithStars, s.playersWithDevice, s.activeStars, s.stuckNow], [20, 15, 40, 0]);
    assert.deepEqual([s.sent, s.failed, s.queuedLate, s.toldUnregistered, s.registeredAfter, s.conversion], [20, 1, 2, 10, 3, 30]);
    assert.deepEqual(s.days.map((d) => d.day), ['2026-12-31', '2026-12-30']);
    assert.equal(s.days[1].conversion, 25);
    assert.deepEqual(s.days[1].skipReasons, [{ reason: 'quiet_hours', count: 1 }, { reason: 'type_disabled:tournament_favorite', count: 1 }]);
    assert.deepEqual(s.skipReasons, [{ reason: 'quiet_hours', count: 5 }, { reason: 'type_disabled:tournament_favorite', count: 1 }]);
    assert.equal(summarizeFavoriteReminderReport({ days: [] }).conversion, null);
});

// ---- 4. the visible surfaces ----------------------------------------------
import { reasonLabel, REPORT_DAY_CHOICES } from '../src/lib/admin/favoriteReminderReport.mjs';

test('the two options sit under the favorite switch and are hidden until the server has them', () => {
    const toggle = read('src/components/notifications/PushNotificationToggle.jsx');
    assert.match(toggle, /if \(t\.key !== 'tournament_favorite'\) return row;/);
    assert.match(toggle, /<FavoriteReminderOptions authFetch=\{authFetch\} disabled=\{muteAll \|\| !on\}/);
    const options = read('src/components/notifications/FavoriteReminderOptions.jsx');
    assert.match(options, /if \(!options\) return null;/);
    assert.match(options, /json\.available !== true/);
    assert.match(options, />Remind Me</);
    assert.match(options, />Also Remind Me Of Its Satellites</);
    // A save is confirmed by the answer; a refusal rolls back and reports (CLAUDE.md 10.87).
    assert.match(options, /!res\.ok \|\| json\.ok !== true \|\| json\.options\?\.leadMinutes !== next\.leadMinutes/);
    assert.match(options, /setOptions\(previous\);\s*onError\?\.\('Could Not Save That Setting'\)/);
    assert.doesNotMatch(options, /supabase|localStorage/);
});

test('the switch no longer promises three minutes, since the player chooses the lead', async () => {
    const { PUSH_TYPES } = await import('../src/lib/push/push-prefs.js');
    const type = PUSH_TYPES.find((t) => t.key === 'tournament_favorite');
    assert.equal(type.label, 'Favorite Tournament Reminders');
    assert.doesNotMatch(type.desc, /3 minutes/);
});

test('the staff page: three states, the admin fetch, a nav entry, no yellow and no em dash', () => {
    const page = read('pages/admin/favorite-reminders.js');
    const css = read('src/components/admin/FavoriteRemindersAdmin.module.css');
    assert.match(page, /adminFetch\(`\/api\/admin\/favorite-reminders\?days=\$\{period\}`/);
    assert.match(page, /installed === false/);
    assert.match(page, /This Is Not A Report Of Zero Reminders/);
    assert.match(page, /role="alert"/);
    for (const label of ['Players With Stars', 'Pushes Sent', 'Registered After Being Told', 'Stuck Now', 'Queued Late', 'Change Notices', 'Bell Only']) {
        assert.ok(page.includes(label), label);
    }
    assert.match(read('src/components/admin/OperatorConsoleShell.jsx'), /\{ href: '\/admin\/favorite-reminders', label: 'Favorite Reminders' \}/);
    for (const source of [page, css, read('src/components/notifications/FavoriteReminderOptions.jsx')]) {
        assert.doesNotMatch(source, /\u2014/);
        assert.doesNotMatch(source, /yellow|gold|amber|#f59e0b|#fbbf24|#facc15|#ffd700/i);
        assert.doesNotMatch(source, /\p{Extended_Pictographic}/u);
    }
    assert.deepEqual([...REPORT_DAY_CHOICES], [2, 7, 14, 30]);
});

test('a held reason reads in plain words, and an unknown one is still shown', () => {
    assert.equal(reasonLabel('quiet_hours'), 'Quiet Hours');
    assert.equal(reasonLabel('type_disabled:tournament_favorite'), 'Category Switched Off');
    assert.equal(reasonLabel('daily_cap_reached:3'), 'Daily Limit Reached');
    assert.equal(reasonLabel('some_new_reason'), 'Some New Reason');
    assert.equal(reasonLabel(''), 'Unknown');
});
