/**
 * Weekly Games, run through the real handlers and the real store against tables
 * held in memory (2026-12-28). Nothing here can reach a network or a mailbox.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { POSTAL_ADDRESS } from '../src/lib/email/postalAddress.mjs';
import {
    buildWeeklyGamesEmail,
    createWeeklyGamesStore,
    forgetWeeklyGamesSubscriber,
    handleWeeklyGamesConfirm,
    handleWeeklyGamesCron,
    handleWeeklyGamesSubscribe,
    handleWeeklyGamesUnsubscribe,
    hashConfirmToken,
    makeWeeklyGamesUnsubscribeToken,
    runWeeklyGamesDigest,
    selectNearbyDigestRows,
    weekKeyFromDate,
} from '../src/lib/retention/weeklyGamesDigest.mjs';

const ENV = { CRON_SECRET: 'unit-test-cron-secret-0123456789', RESEND_API_KEY: 're_test_key', NEXT_PUBLIC_WEEKLY_GAMES_EMAIL: 'on' };
const OFF = { ...ENV, NEXT_PUBLIC_WEEKLY_GAMES_EMAIL: undefined };
const WED = new Date('2026-12-30T15:10:00.000Z');
const SUB = '11111111-1111-4111-8111-111111111111';
const PLAYER = '99999999-9999-4999-8999-999999999999';
const ROOM = {
    id: 10, name: 'Chicago Room', slug: 'chicago-room', city: 'Chicago', state: 'IL', latitude: 41.88, longitude: -87.63,
    is_active: true, is_suppressed: false, canonical_venue_id: null, source: 'pokeratlas', data_quality: 'scraped_verified', venue_type: 'casino',
};
const EVENT = {
    id: 1, venue_id: 10, data_quality:'scraped_verified', tournament_name: 'Wednesday Night', buy_in: 100, start_time: '7:00 PM', day_of_week: 'Wednesday',
    event_date: '2026-12-30', is_active: true, is_suppressed: false, is_recurring: false,
};
const row = (over = {}) => ({
    id: SUB, email: 'player@gmail.com', user_id: null, city: 'Chicago', state: 'IL', latitude: 41.88, longitude: -87.63, radius_miles: 25,
    status: 'confirmed', confirm_token_hash: null, confirm_expires_at: null, confirmed_at: '2026-12-01T00:00:00Z', unsubscribed_at: null, ...over,
});

/** Tables in memory behind the calls the store makes. `broken` names a table that answers with an error. */
function database(tables = {}, { broken = null } = {}) {
    let next = 0;
    const db = { weekly_games_subscriptions: [], weekly_games_sends: [], poker_venues: [], venue_daily_tournaments: [], commander_home_groups: [], home_game_groups: [], ...tables };
    db.client = {
        from(table) {
            const filters = [];
            let work = null;
            let one = false;
            const q = {};
            const run = () => {
                if (table === broken) return { data: null, error: { message: 'timeout' } };
                const all = db[table] ||= [];
                if (work?.insert) {
                    const unique = table === 'weekly_games_sends' ? ['subscription_id', 'week_key'] : ['email'];
                    if (all.some((r) => unique.every((c) => r[c] === work.insert[c]))) return { data: null, error: { code: '23505', message: 'duplicate' } };
                    next += 1;
                    const made = { id: `22222222-2222-4222-8222-${String(next).padStart(12, '0')}`, created_at: new Date().toISOString(), ...work.insert };
                    all.push(made);
                    return { data: one ? made : [made], error: null };
                }
                const hit = all.filter((r) => filters.every((f) => f(r)));
                if (work?.update) hit.forEach((r) => Object.assign(r, work.update));
                if (work?.remove) db[table] = all.filter((r) => !hit.includes(r));
                const data = hit.map((r) => ({ ...r }));
                return { data: one ? data[0] ?? null : data, error: null };
            };
            Object.assign(q, {
                select: () => q, order: () => q, range: () => q, limit: () => q, or: () => q,
                insert: (value) => { work = { insert: value }; return q; },
                update: (value) => { work = { update: value }; return q; },
                delete: () => { work = { remove: true }; return q; },
                eq: (c, v) => { filters.push((r) => r[c] === v); return q; },
                ilike: (c, v) => { const want = v.replace(/\\(.)/g, '$1').toLowerCase(); filters.push((r) => String(r[c]).toLowerCase() === want); return q; },
                in: (c, v) => { filters.push((r) => v.includes(r[c])); return q; },
                is: (c, v) => { filters.push((r) => (r[c] ?? null) === v); return q; },
                gte: (c, v) => { filters.push((r) => r[c] >= v); return q; },
                lte: (c, v) => { filters.push((r) => r[c] <= v); return q; },
                maybeSingle: () => { one = true; return q; },
                then: (done, fail) => Promise.resolve().then(run).then(done, fail),
            });
            return q;
        },
    };
    db.store = createWeeklyGamesStore(db.client);
    return db;
}
const withGames = (subs, rest = {}, options) => database({ weekly_games_subscriptions: subs, poker_venues: [ROOM], venue_daily_tournaments: [EVENT], ...rest }, options);

function reply() {
    return {
        statusCode: 200, headers: {}, body: null,
        setHeader(key, value) { this.headers[key] = value; },
        status(code) { this.statusCode = code; return this; },
        json(value) { this.body = value; return this; },
        send(value) { this.body = value; return this; },
    };
}
async function subscribe(db, { body = {}, user = null, env = ENV, mailOk = true, geocode, limitAddress } = {}) {
    const mailed = [];
    const res = reply();
    await handleWeeklyGamesSubscribe({ method: 'POST', body: { city: 'Chicago', state: 'IL', radiusMiles: 25, email: 'player@gmail.com', ...body } }, res, {
        env, store: db.store, user, geocode, limitAddress,
        sendConfirmEmail: async (m) => { mailed.push(m); return mailOk ? { ok: true, id: 'm' } : { ok: false, error: 'email_not_configured' }; },
    });
    return { res, mailed, answer: { code: res.statusCode, ...res.body } };
}
async function send(db, { env = ENV, now = WED, answer = async () => ({ ok: true, id: 're' }) } = {}) {
    const sent = [];
    const result = await runWeeklyGamesDigest({ env, now, store: db.store, sendEmail: async (m) => { sent.push(m); return answer(m); } });
    return { sent, result };
}
async function press(handler, method, token, db, env = ENV) {
    const res = reply();
    await handler({ method, query: { t: token } }, res, { env, store: db.store });
    return res;
}

test('switched off, nobody can sign up, nothing is written and nothing is sent', async () => {
    const db = withGames([]);
    const asked = await subscribe(db, { env: OFF });
    assert.deepEqual([asked.answer.code, asked.answer.error, asked.mailed.length, db.weekly_games_subscriptions.length], [503, 'not_open', 0, 0]);
    const full = withGames([row()]);
    const { sent, result } = await send(full, { env: OFF });
    assert.deepEqual([sent.length, result.inert, result.reason, full.weekly_games_sends.length], [0, true, 'switched_off', 0]);
    for (const value of ['true', '1', 'ON', '']) assert.equal((await send(full, { env: { ...ENV, NEXT_PUBLIC_WEEKLY_GAMES_EMAIL: value } })).sent.length, 0, value);
    const cron = reply();
    await handleWeeklyGamesCron({ method: 'GET', headers: {} }, cron, { env: ENV, store: full.store, sendEmail: () => assert.fail('sent') });
    assert.equal(cron.statusCode, 401, 'only the scheduler may run it');
    // A person who wants to stop can always stop.
    const stopped = await press(handleWeeklyGamesUnsubscribe, 'POST', makeWeeklyGamesUnsubscribeToken(SUB, ENV), full, OFF);
    assert.deepEqual([stopped.statusCode, full.weekly_games_subscriptions[0].status], [200, 'unsubscribed']);
});

test('nothing is sent until the person presses Confirm; a scanner opening the link confirms nobody', async () => {
    const db = withGames([]);
    const { mailed } = await subscribe(db);
    const token = /weekly-games-confirm\?t=([A-Za-z0-9_-]+)/.exec(mailed[0].text)[1];
    const saved = db.weekly_games_subscriptions[0];
    assert.equal(saved.confirm_token_hash, hashConfirmToken(token));
    assert.doesNotMatch(JSON.stringify(saved), new RegExp(token), 'only the hash is stored');
    assert.equal((await send(db)).sent.length, 0);

    const opened = await press(handleWeeklyGamesConfirm, 'GET', token, db);
    assert.equal(opened.statusCode, 200);
    assert.match(opened.body, /<form method="post" action="\/api\/retention\/weekly-games-confirm\?t=/);
    assert.equal(saved.status, 'pending');
    assert.equal((await send(db)).sent.length, 0);

    assert.match((await press(handleWeeklyGamesConfirm, 'POST', token, db)).body, /Weekly Games Is Confirmed/);
    assert.equal(saved.status, 'confirmed');
    assert.match((await press(handleWeeklyGamesConfirm, 'POST', token, db)).body, /Weekly Games Is Confirmed/, 'a second press is not an error');
    assert.equal((await send(db)).sent.length, 1);
});

test('a confirm link expires after 48 hours, and dies when the person unsubscribes', async () => {
    const db = withGames([]);
    const { mailed } = await subscribe(db);
    const token = /confirm\?t=([A-Za-z0-9_-]+)/.exec(mailed[0].text)[1];
    const saved = db.weekly_games_subscriptions[0];
    assert.ok(Math.abs(Date.parse(saved.confirm_expires_at) - Date.now() - 48 * 3_600_000) < 60_000);
    saved.confirm_expires_at = new Date(Date.now() - 1000).toISOString();
    assert.equal((await press(handleWeeklyGamesConfirm, 'POST', token, db)).statusCode, 400);
    assert.equal(saved.status, 'pending');
    saved.confirm_expires_at = new Date(Date.now() + 3_600_000).toISOString();
    await db.store.unsubscribe(saved.id);
    assert.equal((await press(handleWeeklyGamesConfirm, 'POST', token, db)).statusCode, 400);
    assert.equal(saved.status, 'unsubscribed');
});

test('every email carries a working unsubscribe and the postal address', async () => {
    const db = withGames([row()]);
    const { sent } = await send(db);
    const link = /<(https:\/\/smarter\.poker\/api\/retention\/weekly-games-unsubscribe\?t=[^>]+)>/.exec(sent[0].headers['List-Unsubscribe'])[1];
    assert.equal(sent[0].headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
    for (const part of [sent[0].html, sent[0].text]) assert.ok(part.includes(POSTAL_ADDRESS) && part.includes(link));
    const token = new URL(link).searchParams.get('t');
    const opened = await press(handleWeeklyGamesUnsubscribe, 'GET', token, db);
    assert.match(opened.body, /<form method="post"/);
    assert.equal(db.weekly_games_subscriptions[0].status, 'confirmed', 'opening the link is not a request');
    assert.equal((await press(handleWeeklyGamesUnsubscribe, 'POST', token, db)).statusCode, 200);
    assert.equal(db.weekly_games_subscriptions[0].status, 'unsubscribed');
    assert.equal((await send(db, { now: new Date('2027-01-06T15:10:00Z') })).sent.length, 0);
    assert.equal((await press(handleWeeklyGamesUnsubscribe, 'POST', `${token.slice(0, -2)}xx`, db)).statusCode, 400);
    const down = withGames([row()], {}, { broken: 'weekly_games_subscriptions' });
    const failed = await press(handleWeeklyGamesUnsubscribe, 'POST', token, down);
    assert.equal(failed.statusCode, 500);
    assert.doesNotMatch(failed.body, /You Are Unsubscribed/);
});

test('a stranger can neither change nor discover somebody else\'s subscription', async () => {
    const on = withGames([row()]);
    const asked = await subscribe(on, { body: { city: 'Chicago', radiusMiles: 100 } });
    const fresh = await subscribe(withGames([]));
    assert.deepEqual(asked.answer, fresh.answer, 'the same answer either way');
    assert.equal(on.weekly_games_subscriptions[0].radius_miles, 25);
    assert.match(asked.mailed[0].subject, /Already/);
    // Signed in on an address Auth has not confirmed is still a stranger.
    await subscribe(on, { user: { id: PLAYER, email: 'player@gmail.com' }, body: { radiusMiles: 100 } });
    assert.deepEqual([on.weekly_games_subscriptions[0].radius_miles, on.weekly_games_subscriptions[0].user_id], [25, null]);
    const mine = await subscribe(on, { user: { id: PLAYER, email: 'player@gmail.com', email_confirmed_at: '2026-01-01' }, body: { radiusMiles: 100, email: 'other@gmail.com' } });
    assert.deepEqual([mine.answer.code, mine.mailed.length, on.weekly_games_subscriptions[0].radius_miles], [200, 0, 100]);
    assert.equal(on.weekly_games_subscriptions.length, 1, 'the body address is ignored for a signed-in player');
});

test('asking again after unsubscribing stays off until they confirm, and each address is counted', async () => {
    const db = withGames([row({ status: 'unsubscribed', unsubscribed_at: '2026-12-20T00:00:00Z' })]);
    await subscribe(db);
    const saved = db.weekly_games_subscriptions[0];
    assert.deepEqual([saved.status, saved.unsubscribed_at], ['pending', '2026-12-20T00:00:00Z']);
    assert.equal((await send(db)).sent.length, 0);
    const before = saved.confirm_token_hash;
    const refused = await subscribe(db, { limitAddress: async () => false });
    assert.deepEqual([refused.mailed.length, saved.confirm_token_hash], [0, before], 'over the count, nothing is mailed or changed');
});

test('a confirmation that was not sent is never reported as sent', async () => {
    assert.deepEqual((await subscribe(withGames([]), { mailOk: false })).answer, { code: 502, ok: false, error: 'confirm_email_failed' });
    assert.equal((await subscribe(withGames([], {}, { broken: 'weekly_games_subscriptions' }))).answer.code, 500);
});

test('a town with no poker room is placed by name, and the state is required', async () => {
    const asked = [];
    const geocode = async (...where) => { asked.push(where); return { lat: '41.7508', lng: '-88.1535' }; };
    const db = withGames([]);
    assert.equal((await subscribe(db, { body: { city: 'Naperville', state: 'Illinois' }, geocode })).answer.code, 200);
    assert.deepEqual(asked, [['Naperville', 'IL']]);
    assert.equal(db.weekly_games_subscriptions[0].latitude, 41.7508);
    assert.equal((await subscribe(db, { body: { city: 'Nowhereville' }, geocode: async () => null })).answer.error, 'city_not_found');
    assert.equal((await subscribe(db, { body: { state: '' } })).answer.error, 'state_invalid');
});

test('one email a week: a second pass, two passes at once and a lost receipt never send twice', async () => {
    const db = withGames([row()]);
    const both = await Promise.all([send(db), send(db)]);
    assert.equal(both[0].sent.length + both[1].sent.length, 1);
    assert.equal((await send(db, { now: new Date('2026-12-30T16:10:00Z') })).sent.length, 0);
    assert.equal(weekKeyFromDate(WED), '2026-W53');
    // Sent, but the receipt was lost: the hour-later pass repeats the same key, which Resend answers once.
    const lost = withGames([row()], { weekly_games_sends: [{ id: 'old', subscription_id: SUB, week_key: '2026-W53', status: 'pending', created_at: new Date(Date.now() - 3_600_000).toISOString() }] });
    const claims = await Promise.all([1, 2].map(() => lost.store.claimSend({ subscriptionId: SUB, weekKey: '2026-W53' })));
    assert.deepEqual(claims.map((c) => c.claimed).sort(), [false, true], 'only one pass takes over an old claim');
    assert.equal((await send(withGames([row()]))).sent[0].idempotencyKey, `weekly-games/2026-W53/${SUB}`);
});

test('a failed send is given back for the next pass, and one bad row does not stop the rest', async () => {
    const other = '33333333-3333-4333-8333-333333333333';
    const db = withGames([row(), row({ id: other, email: 'second@gmail.com' })]);
    const first = await send(db, { answer: async (m) => (m.to === 'player@gmail.com' ? { ok: false, error: 'resend 500' } : { ok: true, id: 'x' }) });
    assert.deepEqual([first.result.sent, first.result.failed], [1, 1]);
    const second = await send(db);
    assert.deepEqual(second.sent.map((m) => m.to), ['player@gmail.com']);
});

test('the last look before the send: unsubscribed since, muted, self-excluded or unreadable is not sent', async () => {
    const linked = row({ user_id: PLAYER });
    const cases = [
        [{ notification_preferences: [{ user_id: PLAYER, mute_all: true }] }, 0],
        [{ responsible_gaming_limits: [{ user_id: PLAYER, self_excluded_until: '2099-01-01T00:00:00Z' }] }, 0],
        [{ notification_preferences: [{ user_id: PLAYER, mute_all: false }] }, 1],
    ];
    for (const [tables, count] of cases) assert.equal((await send(withGames([{ ...linked }], tables))).sent.length, count, JSON.stringify(tables));
    const blind = await send(withGames([{ ...linked }], {}, { broken: 'responsible_gaming_limits' }));
    assert.deepEqual([blind.sent.length, blind.result.failed], [0, 1]);
    const db = withGames([row()]);
    const load = db.store.loadNearbySources;
    db.store.loadNearbySources = async function leaving(args) { await db.store.unsubscribe(SUB); return load.call(this, args); };
    assert.equal((await send(db)).sent.length, 0, 'left while the email was being written');
});

test('no nearby games means no email', async () => {
    const db = database({ weekly_games_subscriptions: [row()] });
    const { sent, result } = await send(db);
    assert.deepEqual([sent.length, result.empty, db.weekly_games_sends.length], [0, 1, 0]);
});

test('the list keeps this week, listed rooms and public games, and invents nothing', () => {
    const group = (over) => ({ id: 'a', name: 'Public Home Game', city: 'Chicago', state: 'IL', latitude: 41.89, longitude: -87.64, is_private: false, is_active: true, default_stakes: '2/5', ...over });
    const digest = selectNearbyDigestRows({
        venues: [ROOM, { ...ROOM, id: 11, name: 'Second Room' }, { ...ROOM, id: 99, name: 'Far Room', latitude: 34.05, longitude: -118.24 }],
        tournaments: [
            EVENT, { ...EVENT, id: 2, venue_id: 99 }, { ...EVENT, id: 3, event_date: '2027-02-10' }, { ...EVENT, id: 4, is_suppressed: true },
            { ...EVENT, id: 5, venue_id: 11, tournament_name: 'No Price Listed', buy_in: null, event_date: '2027-01-01', day_of_week: 'Friday', last_scraped: '2026-12-29T00:00:00Z' },
            { ...EVENT, id: 6, event_date: '2026-12-31' }, { ...EVENT, id: 7, event_date: '2027-01-01' }, { ...EVENT, id: 8, event_date: '2027-01-02' },
            { ...EVENT, id: 9, venue_id: 11, tournament_name: 'Undated Weekday Only', event_date: null, day_of_week: 'Friday', last_scraped: '2026-12-29T00:00:00Z' },
        ],
        commanderGroups: [group(), group({ id: 'b', name: 'Private Game', is_private: true })],
        homeGameGroups: [group(), group({ id: 'c', name: 'City Private Group', is_private: true })],
        lat: 41.88, lng: -87.63, radiusMiles: 25, now: WED,
    });
    assert.deepEqual(digest.tournaments.map((t) => t.when), ['Wed, Dec 30, 7:00 PM', 'Thu, Dec 31, 7:00 PM', 'Fri, Jan 1, 7:00 PM', 'Fri, Jan 1, 7:00 PM'], 'three a room at most');
    assert.deepEqual(digest.homeGames.map((g) => g.name), ['Public Home Game']);
    const mail = buildWeeklyGamesEmail({ city: 'Chicago', radiusMiles: 25, digest, unsubscribeHref: 'https://x/u', pageUrl: 'https://x/p' });
    assert.match(mail.text, /No Price Listed Fri, Jan 1, 7:00 PM\.\n/, 'an unknown price is left out, never called free');
    assert.doesNotMatch(mail.html + mail.text, /No Buy-In|Free Diamonds|VIP|\u2014/);
});

test('closing an account takes its address off the list', async () => {
    const db = withGames([row({ user_id: PLAYER })]);
    await forgetWeeklyGamesSubscriber(db.client, PLAYER);
    assert.doesNotMatch(JSON.stringify(db.weekly_games_subscriptions), /player@gmail\.com|Chicago/);
    assert.equal((await send(db)).sent.length, 0);
});

test('a weekday, retired date or projection never supplies a nearby email occurrence', () => {
    const bad = [
        {event_date:null}, {event_date:'1970-01-01'}, {event_date:'2027-02-05'},
        {event_date:'2026-12-25'}, {flags:['pnm_recurring_projection']},
        {data_quality:'stale'}, {data_quality:'pending'}, {data_quality:null},
    ];
    const select = tournaments => selectNearbyDigestRows({
        venues:[ROOM], tournaments, lat:41.88,lng:-87.63,radiusMiles:25,now:WED,
    }).tournaments;
    const recurring = {...EVENT,day_of_week:'Friday',event_date:'2027-01-01',
        last_scraped:'2026-12-29T10:00:00Z',is_recurring:true};
    assert.equal(select([recurring]).length,1);
    for (const override of bad) assert.deepEqual(select([{...recurring,...override}]),[],JSON.stringify(override));
});
