/**
 * Personal invite links, where a signup came from, and the city reminder
 * (started 2026-12-27, reviewed and rebuilt 2026-12-28).
 *
 * What the review found, each pinned below:
 *  - The city page was a redirect off the Hub that could run while the first-screen
 *    check was still asking, so it could come before the opening and the cards
 *    (CLAUDE.md 10.73). A failed read counted as "no city". It is now one line in
 *    the Hub's corner reminder, last in order, and only on a real answer.
 *  - Four referral doors were moved behind a "fraud" check in the browser-facing
 *    routes. The database pays on the phone, the email and the club join without
 *    those routes, so it guarded nothing; its device rule compares keys that are
 *    hashed per account and can never match; and its cap of ten a day would have
 *    left real referrals unrecorded (one player had 31 paid in a day), against
 *    the owner's "PAY OUT DIAMONDS FOR ALL REFERRALS".
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { normalizePlayerInviteCode, playerInviteUrl, playerInviteSignupHref } from '../src/lib/growth/playerInviteLink.mjs';
import { attributionRowFromMetadata, recentAccount } from '../src/lib/growth/signupAttribution.mjs';
import { attributionSavedKey, persistSignupAttribution } from '../src/lib/growth/persistSignupAttribution.mjs';
import { CITY_WELCOME_SINCE, cityWelcomeAccount, cityWelcomeDue, cleanCityName, cleanRegion } from '../src/lib/growth/cityWelcome.mjs';
import { firstTouchMetadata, recordFirstTouch } from '../src/lib/acquisition/firstTouch.mjs';
import { isInvitedDestination } from '../src/lib/firstStops.mjs';
import { createRouteContext, loadModule, response } from './helpers/api-route-vm.mjs';

const ROOT = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, ROOT), 'utf8');
const ID = '11111111-1111-4111-8111-111111111111';

test('a personal invite link is /join/<code> and opens signup with the same ref', () => {
    assert.equal(normalizePlayerInviteCode('0042'), '42');
    assert.equal(normalizePlayerInviteCode('sp-56737b'), 'SP-56737B');
    assert.equal(normalizePlayerInviteCode('WELCOME500'), null, 'a promo code is never an invite');
    assert.equal(playerInviteUrl('SP-56737B'), 'https://smarter.poker/join/SP-56737B');
    assert.equal(playerInviteUrl(null), 'https://smarter.poker/auth/signup');
    assert.equal(playerInviteSignupHref('42'), '/auth/signup?ref=42');
    assert.equal(isInvitedDestination('/join/42'), true, 'an invited player keeps the referral lane');
});

async function openJoin(code, { ua = 'Mozilla/5.0', bind } = {}) {
    const calls = [];
    // The page's real server half; the rest of the file is JSX.
    const source = read('pages/join/[code].js');
    const server = source.slice(source.indexOf('export async function getServerSideProps'), source.indexOf('export default')).replace('export ', '');
    const deps = {
        normalizePlayerInviteCode, playerInviteSignupHref, console: { warn() {} },
        isLinkPreviewBot: (value) => /facebookexternalhit/.test(value),
        bindSignupReferral: async (_req, _res, value) => { calls.push('bind'); return bind(value); },
        resolveSignupReferralCode: async (value) => { calls.push('resolve'); return bind(value); },
        signupHrefForBinding: (r) => `/auth/signup?ref=${r.code}`,
    };
    const run = new Function(...Object.keys(deps), `${server}; return getServerSideProps;`)(...Object.values(deps));
    const out = await run({ params: { code }, req: { headers: { 'user-agent': ua } }, res: { setHeader() {} } });
    return { calls, out: JSON.parse(JSON.stringify(out)) };
}

test('the join page binds a person, never a preview crawler, and a failed lookup keeps the invite', async () => {
    const found = async (code) => ({ code, alias: 'KingFish' });
    const person = await openJoin('42', { bind: found });
    assert.deepEqual([person.calls, person.out.props.signupHref], [['bind'], '/auth/signup?ref=42']);
    const crawler = await openJoin('42', { ua: 'facebookexternalhit/1.1', bind: found });
    assert.deepEqual([crawler.calls, crawler.out.props.preview], [['resolve'], true]);
    assert.equal((await openJoin('42', { bind: async () => null })).out.notFound, true, 'no such player');
    const down = await openJoin('42', { bind: async () => { throw new Error('timeout'); } });
    assert.equal(down.out.props?.signupHref, '/auth/signup?ref=42', 'could not ask is not "no such player"');
});

test('every referral door settles in the database and nothing in front of it can withhold one', () => {
    assert.equal(existsSync(new URL('src/lib/growth/settleReferralWithFraud.mjs', ROOT)), false);
    for (const door of ['pages/api/auth/ensure-profile.js', 'pages/api/profile/signup-details.js', 'pages/api/rewards/referral.js', 'pages/api/social/referral.js']) {
        assert.match(read(door), /rpc\('fn_settle_signup_referral'/, door);
        assert.doesNotMatch(read(door), /fraud_verdict|DAILY_PAID_CAP/, door);
    }
});

test('the invite page states the amounts and the rule the ledger pays', () => {
    const page = read('pages/hub/invite.js');
    assert.match(page, /\{REFERRAL\.referrer\} Diamonds And Your Friend Receives \{REFERRAL\.referee\} Diamonds Once They Verify Phone And Email And Join The KINGS CLUB/);
    assert.doesNotMatch(page, /VIP|500\+ Free Diamonds When They Sign Up/);
    assert.match(read('src/config/diamondRewards.js'), /referrer: 500/);
    assert.match(read('src/config/diamondRewards.js'), /referee: 100/);
    assert.match(read('src/components/ui/InviteFriendsModal.jsx'), /href="\/hub\/invite"/, 'reachable from Invite Friends');
});

function browser({ path = '/', search = '', referrer = '', store = new Map() } = {}) {
    return {
        store,
        localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) },
        location: { pathname: path, search, protocol: 'https:' },
        document: { cookie: '', referrer },
    };
}

test('first touch keeps the landing page without the code, the first code and the first outside site', () => {
    const at = Date.parse('2026-12-27T18:00:00Z');
    const first = browser({ path: '/join/42', search: '?utm_source=member_share&utm_medium=referral', referrer: 'https://facebook.com/' });
    recordFirstTouch(first, at);
    const meta = firstTouchMetadata(first, at + 1);
    assert.deepEqual([meta.acquisition_landing_path, meta.acquisition_ref_code, meta.acquisition_referrer], ['/join', '42', 'facebook.com']);
    // An outside site with no invite was written down and then never read again.
    const store = new Map();
    recordFirstTouch(browser({ path: '/freerolls', referrer: 'https://www.google.com/', store }), at);
    assert.equal(firstTouchMetadata(browser({ path: '/auth/signup', referrer: 'https://smarter.poker/', store }), at + 1).acquisition_referrer, 'google.com');
    const later = firstTouchMetadata(browser({ path: '/join/7', referrer: 'https://bing.com/', store }), at + 2);
    assert.deepEqual([later.acquisition_referrer, later.acquisition_ref_code], ['google.com', '7'], 'the first of each is kept');
    assert.equal(read('public/start/lib/firstTouch.mjs'), read('src/lib/acquisition/firstTouch.mjs'));
});

test('where a signup came from is saved once, and nobody else costs a request', async () => {
    const now = Date.parse('2026-12-28T18:00:00Z');
    const visit = async (session, { ok = true, marked = false } = {}) => {
        const win = browser();
        if (session) win.store.set('smarter-poker-auth', JSON.stringify(session));
        if (marked) win.store.set(attributionSavedKey(ID), '1');
        let calls = 0;
        await persistSignupAttribution({ win, now, fetchImpl: async () => { calls += 1; return { ok }; } });
        return [calls, win.store.get(attributionSavedKey(ID)) === '1'];
    };
    const account = (created) => ({ access_token: 't', user: { id: ID, created_at: created } });
    assert.deepEqual(await visit(null), [0, false]);
    assert.deepEqual(await visit(account('2026-01-01T00:00:00Z')), [0, false]);
    assert.deepEqual(await visit(account('2026-12-28T17:00:00Z')), [1, true]);
    assert.deepEqual(await visit(account('2026-12-28T17:00:00Z'), { marked: true }), [0, true]);
    assert.deepEqual(await visit(account('2026-12-28T17:00:00Z'), { ok: false }), [1, false], 'a failed save is tried again');
    const row = attributionRowFromMetadata({ acquisition_landing_path: '/join', acquisition_utm_source: 'Member_Share', acquisition_referrer: 'https://www.facebook.com/story', acquisition_ref_code: '42' });
    assert.deepEqual([row.landing_path, row.utm_source, row.referrer_host, row.ref_code], ['/join', 'member_share', 'facebook.com', '42']);
    assert.match(read('pages/api/admin/signup-attribution.js'), /withAdminSecondFactor\(handler\)/);
});

test('a new account is known by the stored account, never by a session that has no creation date', async () => {
    const now = Date.parse('2027-01-01T18:00:00Z');
    const db = (user, error = null) => ({ auth: { admin: { getUserById: async () => ({ data: { user }, error }) } } });
    const fresh = { id: ID, created_at: '2026-12-31T00:00:00Z', user_metadata: { acquisition_landing_path: '/join' } };
    assert.equal(await recentAccount(db(fresh), ID, now), fresh);
    assert.equal(await recentAccount(db({ ...fresh, created_at: '2026-01-01T00:00:00Z' }), ID, now), null);
    await assert.rejects(recentAccount(db({ id: ID }), ID, now));
    await assert.rejects(recentAccount(db(null, { message: 'down' }), ID, now));
    const route = read('pages/api/growth/attribution.js');
    assert.doesNotMatch(route, /user\.created_at/);
    assert.match(route, /await recentAccount\(supabase, user\.id\)/);
});

test('the city reminder is asked of new accounts only, and only a real answer makes it due', () => {
    const now = CITY_WELCOME_SINCE + 86_400_000;
    const user = { id: ID, created_at: new Date(CITY_WELCOME_SINCE + 1000).toISOString() };
    const due = (answer, who = user, at = now) => cityWelcomeDue({ user: who, answer, now: at });
    assert.equal(due({ city: null, skipped: false }), true);
    assert.equal(due({ city: 'Austin', skipped: false }), false);
    assert.equal(due({ city: null, skipped: true }), false);
    for (const unknown of [null, {}, { error: 'Your City Could Not Be Read.' }]) assert.equal(due(unknown), false, 'a failed read is not "no city"');
    assert.equal(cityWelcomeAccount({ ...user, created_at: '2026-12-20T00:00:00Z' }, now), false, 'nobody who was here before it');
    assert.equal(due({ city: null, skipped: false }, user, now + 30 * 86_400_000), false);
    assert.deepEqual([cleanRegion('Illinois'), cleanRegion('il'), cleanRegion('Ontario')], ['IL', 'IL', 'Ontario'], 'rooms store IL');
    for (const pattern of ['%', 'A_stin', 'Aus*tin', '<script>']) assert.equal(cleanCityName(pattern), null, pattern);
});

test('the city page never moves a player and always comes last (CLAUDE.md 10.73)', () => {
    const hub = read('pages/hub/index.js');
    assert.doesNotMatch(hub, /\/hub\/near-you|CITY_WELCOME_PATH/, 'the Hub sends nobody there');
    const at = hub.indexOf('// The city welcome is one more line');
    const effect = hub.slice(at, hub.indexOf('// Special unlocked card IDs', at));
    assert.match(effect, /phonePromptEligible !== false \|\| !inviteSettled \|\| redirectingToWelcome \|\| sentToFirstScreen\.current/);
    assert.match(effect, /owesSignupDetails\(authUser\)/);
    assert.match(effect, /getItem\('phone_prompt_shown'\) === '1'/, 'never in the visit that showed the first screens');
    assert.doesNotMatch(effect, /router\./);
    const nudge = read('src/components/hub/WelcomePackageNudge.jsx');
    assert.match(nudge, /const cityMode = !step2Pending && !isVip && !phoneUnverified && !kingsClubMode && cityMissing === true;/);
    for (const file of ['src/lib/firstStops.mjs', 'pages/auth/callback.js', 'pages/auth/signup.js', 'pages/hub/welcome.js', 'pages/hub/verify-phone.js']) {
        assert.doesNotMatch(read(file), /\/hub\/near-you/, file);
    }
});

/** The real route against tables that answer as told. */
async function homeCity(req, { tables = {}, broken = null, fetchImpl } = {}) {
    const saved = [];
    const sent = [];
    const db = {
        rpc: async (name, args) => { saved.push([name, { ...args }]); return broken === 'rpc' ? { data: null, error: { message: 'x' } } : { data: { ok: true }, error: null }; },
        from: (table) => {
            const q = {};
            for (const f of ['select', 'eq', 'ilike', 'limit', 'in', 'maybeSingle']) q[f] = () => q;
            q.then = (done) => done(table === broken ? { data: null, error: { message: 'timeout' } } : { data: tables[table] ?? null, error: null });
            return q;
        },
    };
    const lists = await import('../src/lib/poker-near-me/listedRooms.mjs');
    const route = await loadModule('pages/api/growth/home-city.js', {
        supabaseServerClient: { createClient: () => db }, serviceRoleKey: { requireServiceRoleKey: () => 'k', sendServiceKeyMissing() {} },
        serverAuth: { getServerUserWithFallback: async () => ({ user: req.anonymous ? null : { id: ID } }) },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {}, write: {} } },
        cityWelcome: { cleanCityName, cleanRegion }, listedRooms: lists,
        intentPagesServer: { nextTournamentsAt: async () => [], requestOrigin: () => 'https://smarter.poker' }, tonightNearTown: { roomsAround: async () => [] },
    }, createRouteContext({ fetch: async (url) => { sent.push(String(url)); return fetchImpl(); }, URLSearchParams, AbortSignal, console: { warn() {} } }));
    const res = response();
    await route.namespace.default({ query: {}, headers: {}, ...req }, res);
    return { status: res.statusCode, body: JSON.parse(JSON.stringify(res.body)), saved, sent };
}

test('the city route acts on the signed-in player only and tells "could not read" from "nothing there"', async () => {
    assert.equal((await homeCity({ method: 'GET', anonymous: true })).status, 401);
    const mine = await homeCity({ method: 'POST', body: { userId: 'somebody-else', city: 'Chicago', state: 'Illinois' } });
    assert.deepEqual(mine.saved, [['fn_growth_save_home_city', { p_user: ID, p_city: 'Chicago', p_state: 'IL', p_skip: false }]]);
    assert.deepEqual(mine.body.nearby, { venues: [], homeGames: [], tournaments: [], barNights: null }, 'the schedule was never read here, and is not reported as empty');
    const blind = await homeCity({ method: 'POST', body: { city: 'Chicago' } }, { broken: 'poker_venues' });
    assert.deepEqual([blind.status, blind.body.nearby], [200, null]);
    assert.equal((await homeCity({ method: 'POST', body: { city: 'Chicago' } }, { broken: 'rpc' })).status, 503);
    assert.equal((await homeCity({ method: 'GET' }, { broken: 'growth_city_welcome' })).status, 503, 'an unread skip is not "never skipped"');
    assert.equal((await homeCity({ method: 'POST', body: { city: 'Chi%' } })).status, 400);
});

test('a shared position is rounded before it leaves, is not saved, and a refusal is not a crash', async () => {
    const body = { lat: 41.720512, lng: -87.747931 };
    const found = await homeCity({ method: 'POST', body }, { fetchImpl: async () => ({ ok: true, json: async () => ({ address: { town: 'Oak Lawn', state: 'Illinois' } }) }) });
    assert.deepEqual([found.status, found.body, found.saved], [200, { city: 'Oak Lawn', state: 'IL' }, []]);
    assert.match(found.sent[0], /lat=41\.72&lon=-87\.75&/);
    const down = await homeCity({ method: 'POST', body }, { fetchImpl: async () => { throw new Error('down'); } });
    assert.equal(down.status, 502);
    assert.doesNotMatch(read('pages/hub/near-you.js'), /[?&]lat=/, 'a position never goes in an address');
});

// 2027-01-02: the World Hub sends every player with no town here, whatever the age of their account,
// and offers games within 25 miles. This page listed the one town only, so it could say "none" over them.
test('the city page shows tonight first within 25 miles, can be skipped, and leads back to the Hub', () => {
    const route = read('pages/api/growth/home-city.js');
    assert.match(route, /nightsNearTown\(supabase, \{ city, state: state \|\| undefined, limit: SHOWN \}\)\.catch\(\(\) => null\)/);
    const page = read('pages/hub/near-you.js');
    assert.doesNotMatch(page, /cityWelcomeAccount|created_at/, 'an older account may use it');
    assert.ok(page.indexOf('title="Bar And League Poker Nights"') < page.indexOf('title="Poker Rooms"'));
    assert.match(page, /homeCity\(\{ skip: true \}\);\s*await router\.replace\('\/hub'\)/);
    assert.match(page, /role="status">Your Town Is Saved\. <Link href="\/hub"/);
    assert.match(page, /id="city-state".* required /, 'a town with no state finds no game, and the question is not asked twice');
});
