/**
 * Route audit WH-D4 (2026-12-10). POST /api/venues/reviews paid a fixed 50
 * diamonds through the legacy add_diamonds_to_balance with a null reference
 * id: outside award_diamonds_v2's per-action limit, once-per-venue rule and
 * daily and monthly caps, at twice the catalog amount, up to three times a
 * day, for a moderation-flagged review too, and in addition to what
 * /api/rewards/venue-review pays for the same review.
 *
 * It now asks award_diamonds_v2 for the catalog's `venue_review` action with
 * the same reference id the rewards route uses. These cases run the real
 * route file (its Hono router is replaced by a small stand-in that routes the
 * same way; the handlers and the Node adapter are the real code).
 * Run: node --experimental-vm-modules --test __tests__/venue-review-reward-goes-through-the-capped-award-function.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRouteContext, loadModule, response, fakeSupabase } from './helpers/api-route-vm.mjs';

const USER = '99999999-9999-4999-8999-999999999999';
const VENUE = '4242';

/** Just enough of Hono for this file: basePath, use('*'), post, fetch. */
class HonoDouble {
    constructor() { this.base = ''; this.middleware = []; this.routes = new Map(); }
    basePath(base) { this.base = base; return this; }
    use(_pattern, fn) { this.middleware.push(fn); return this; }
    post(path, fn) { this.routes.set(`POST ${this.base}${path}`, fn); return this; }
    async fetch(request, env) {
        const store = new Map();
        const c = {
            env,
            req: { json: () => request.json() },
            get: key => store.get(key),
            set: (key, value) => store.set(key, value),
            json: (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }),
            body: (body, status = 200) => new Response(body, { status }),
        };
        const handler = this.routes.get(`${request.method} ${new URL(request.url).pathname}`);
        if (!handler) return c.json({ error: 'not found' }, 404);
        let index = 0;
        const next = async () => {
            const fn = this.middleware[index++];
            if (fn) { c.result = (await fn(c, next)) || c.result; return undefined; }
            c.result = await handler(c);
            return undefined;
        };
        await next();
        return c.result;
    }
}

async function submitReview({ venueId = VENUE, checkedIn = true, moderation = 'PASS', verdict = { success: true, awarded: 25, reason: 'ok' }, legacyWorks = true } = {}) {
    const db = fakeSupabase({
        tables: {
            user_venue_checkins: checkedIn ? [{ id: 'checkin-1', user_id: USER, venue_id: venueId, review_completed: false, checkin_time: '2026-12-09T20:00:00Z' }] : [],
            profiles: [{ id: USER, username: 'reviewer', display_name: 'A Reviewer' }],
            poker_venues: [{ id: 4242, name: 'Fixture Card Room' }],
            venue_reviews: [],
        },
        rpc: {
            recalculate_venue_trust_score: async () => ({ data: null, error: null }),
            award_diamonds_v2: async () => ({ data: verdict, error: null }),
            add_diamonds_to_balance: async () => (legacyWorks ? { data: null, error: null } : { data: null, error: { message: 'gone' } }),
        },
    });
    const context = createRouteContext({
        process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'unit-test', NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid', XAI_API_KEY: 'unit-test' } },
        Request, Response, Headers, Buffer, JSON, Date, Number, String, Object, Array, parseInt, parseFloat, isNaN, Math,
        require(name) {
            if (name.endsWith('serverAuth')) return { getServerUserWithFallback: async () => ({ user: { id: USER } }) };
            if (name === '@supabase/supabase-js') return { createClient: () => db };
            throw new Error(`unexpected require: ${name}`);
        },
    });
    const dependencies = {
        hono: { Hono: HonoDouble },
        supabaseServerClient: { createClient: () => db },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {} } },
        notify: { notifyVenueAlert: async () => {} },
        apiErrorHandler: { reportApiError() {} },
        grokClient: { getGrokClient: () => ({ chat: { completions: { create: async () => ({ choices: [{ message: { content: moderation } }] }) } } }) },
        // 2026-12-10 (W1-E): moderation goes through the shared helper.
        reviewModeration: await import('../src/lib/ai/reviewModeration.mjs'),
        awardGuard: { safeAward: async (client, args) => { const { data, error } = await client.rpc('award_diamonds_v2', args); return error ? { ok: false, data: null, error } : { ok: true, data, error: null }; } },
    };
    const route = await loadModule('pages/api/venues/[...slug].js', dependencies, context);
    const res = response();
    res.writableEnded = false;
    await route.namespace.default({
        method: 'POST', url: '/api/venues/reviews',
        headers: { host: 'smarter.poker', authorization: 'Bearer player-token', 'content-type': 'application/json' },
        body: { venueId, rating: 5, body: 'Friendly dealers, soft 1/3 game, comped coffee, and the list moved quickly all night.' },
    }, res);
    const body = typeof res.body === 'string' ? JSON.parse(res.body) : res.body;
    return { res, body, db, awards: db.calls.rpc.filter(call => call.name === 'award_diamonds_v2'), legacy: db.calls.rpc.filter(call => call.name === 'add_diamonds_to_balance') };
}

test('legitimate: a checked-in reviewer is paid the catalog reward through award_diamonds_v2, once per venue', async () => {
    const { res, body, db, awards } = await submitReview();
    assert.equal(res.statusCode, 200, JSON.stringify(body));
    assert.equal(db.tables.venue_reviews.length, 1, 'the review is saved');
    assert.equal(awards.length, 1);
    assert.deepEqual(
        { user: awards[0].args.p_user_id, action: awards[0].args.p_action_key, reference: awards[0].args.p_reference_id, target: awards[0].args.p_target_id },
        { user: USER, action: 'venue_review', reference: `venue_review_${USER}_${VENUE}`, target: VENUE },
    );
    assert.equal(Object.keys(awards[0].args).some(key => /amount/i.test(key)), false, 'the route never names an amount');
    assert.equal(body.diamonds_awarded, 25, 'the answer reports what the function paid');
    assert.match(body.message, /25 diamonds/);
});

test('restricted: nothing is paid through the legacy balance function, and no fixed 50 is promised', async () => {
    const { body, legacy } = await submitReview();
    assert.equal(legacy.length, 0, 'add_diamonds_to_balance is not called');
    assert.doesNotMatch(body.message, /50 diamonds/);
});

test('restricted: when the award function refuses (already paid for this venue, daily limit, cap) the review is saved and nothing is paid', async () => {
    for (const reason of ['duplicate', 'action_limit', 'daily_cap']) {
        const { res, body, db, legacy } = await submitReview({ verdict: { success: false, awarded: 0, reason } });
        assert.equal(res.statusCode, 200);
        assert.equal(body.success, true);
        assert.equal(body.diamonds_awarded, 0);
        assert.equal(db.tables.venue_reviews.length, 1);
        assert.equal(legacy.length, 0);
    }
});

test('restricted: a review the moderation step flags is saved and earns nothing', async () => {
    const { body, db, awards, legacy } = await submitReview({ moderation: 'FLAG' });
    assert.equal(db.tables.venue_reviews[0].is_flagged, true);
    assert.equal(awards.length + legacy.length, 0);
    assert.equal(body.diamonds_awarded, 0);
});

test('restricted: no check-in, no review and no reward', async () => {
    const { res, db, awards, legacy } = await submitReview({ checkedIn: false });
    assert.equal(res.statusCode, 403);
    assert.equal(db.tables.venue_reviews.length, 0);
    assert.equal(awards.length + legacy.length, 0);
});

// 2026-12-11 (route read-through, note N2). The venue id comes from the caller.
// /checkin can only prove presence at a room in the directory, so a check-in
// row for an id that is not one must not unlock the award: wherever the
// check-in column accepts such an id, each invented id paid once.
test('a review for an id that is not a room in the directory is saved and earns nothing', async () => {
    for (const venueId of ['made-up-room-17', '4242abc', '987654']) {
        const { res, body, db, awards } = await submitReview({ venueId });
        assert.equal(res.statusCode, 200, venueId);
        assert.equal(db.tables.venue_reviews.length, 1, `${venueId}: the review itself is still saved`);
        assert.equal(awards.length, 0, `${venueId}: no award is requested`);
        assert.equal(body.diamonds_awarded, 0);
    }
});

test('a review for a listed room is still paid as before', async () => {
    const { body, awards } = await submitReview();
    assert.equal(awards.length, 1);
    assert.equal(awards[0].args.p_reference_id, `venue_review_${USER}_${VENUE}`);
    assert.equal(body.diamonds_awarded, 25);
});

