/**
 * Route audit WH-D4 (2026-12-10). The catalog's rule for a social reward is
 * "account 24 hours old AND a proven mailbox". The mailbox half lived only in
 * /api/rewards/claim, which no longer pays social actions. The five routes
 * that do pay them (share, social-post, comment, reaction, follow) checked
 * the account age only, so an account made by /api/reddit/start-signup
 * (confirmed with no mail sent, marked email_ownership = 'unproven') was paid
 * every social reward a day after it was created.
 *
 * These cases run the five real handlers with the real eligibility rule and
 * the real mailbox gate (src/lib/emailVerifiedGate.js).
 * Run: node --experimental-vm-modules --test __tests__/social-rewards-need-a-mailbox-proven-email.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRouteContext, loadModule, response, fakeSupabase } from './helpers/api-route-vm.mjs';

const ROOT = process.env.API_ROUTE_VM_ROOT ? resolve(process.env.API_ROUTE_VM_ROOT) + '/' : fileURLToPath(new URL('../', import.meta.url));
const gate = createRequire(fileURLToPath(new URL('../', import.meta.url)))('./src/lib/emailVerifiedGate.js');

const USER = '44444444-4444-4444-8444-444444444444';
const OTHER = '55555555-5555-4555-8555-555555555555';
const POST_MINE = 'post-mine';
const POST_THEIRS = 'post-theirs';
const COMMENT = 'comment-mine';
const LONG_AGO = '2026-01-01T00:00:00Z';

const ordinary = { id: USER, email: 'player@example.com', email_confirmed_at: LONG_AGO, created_at: LONG_AGO, app_metadata: { provider: 'email' } };
const redditUnproven = { ...ordinary, app_metadata: { signup_route: 'reddit_start', email_ownership: 'unproven' } };
const neverConfirmed = { ...ordinary, email_confirmed_at: null };
// What the patched auth.getUser returns on its fast path: no confirmed flag.
const localJwtOf = user => ({ id: user.id, email: user.email, role: 'authenticated', aud: 'authenticated', app_metadata: user.app_metadata || {}, user_metadata: {} });

const ROUTES = [
    ['share', { shareType: 'score_card', contentId: 'hand-1' }],
    ['social-post', { postId: POST_MINE }],
    ['comment', { commentId: COMMENT }],
    ['reaction', { postId: POST_THEIRS }],
    ['follow', { followingId: OTHER }],
];

function world(authRecord, { emailVerified = false, createdAt = LONG_AGO, failures = {} } = {}) {
    return fakeSupabase({
        failures,
        authUsers: { [USER]: authRecord },
        tables: {
            profiles: [{ id: USER, email_verified: emailVerified, created_at: createdAt }],
            social_posts: [
                { id: POST_MINE, author_id: USER, content: 'A post long enough to pass the quality bar.' },
                { id: POST_THEIRS, author_id: OTHER, content: 'Somebody else wrote this one.' },
            ],
            social_comments: [{ id: COMMENT, author_id: USER, content: 'A comment long enough.' }],
            social_likes: [{ id: 'like-1', post_id: POST_THEIRS, user_id: USER }],
            social_interactions: [],
            social_follows: [{ id: 'follow-1', follower_id: USER, following_id: OTHER }],
        },
    });
}

async function call(routeName, body, db, tokenUser) {
    const awards = [];
    db.auth.getUser = async () => ({ data: { user: tokenUser }, error: null });
    const context = createRouteContext({
        process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'unit-test', NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid' } },
        Date, Intl, JSON, Object, Number, String, Promise,
    });
    const dependencies = {
        supabaseServerClient: { createClient: () => db },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {} } },
        apiErrorHandler: { reportApiError() {} },
        awardGuard: { safeAward: async (_client, args) => { awards.push(args); return { ok: true, data: { success: true, awarded: 5, reason: 'ok' } }; } },
    };
    try {
        dependencies.socialRewardEligibility = await loadModule('src/lib/rewards/socialRewardEligibility.js', { emailVerifiedGate: gate }, context);
    } catch (error) {
        // The tree before the fix has no such module and its routes do not import it.
        if (error?.code !== 'ENOENT') throw error;
    }
    const route = await loadModule(`pages/api/rewards/${routeName}.js`, dependencies, context);
    const res = response();
    await route.namespace.default({ method: 'POST', headers: { authorization: 'Bearer local-test-token' }, body, query: {} }, res);
    return { res, awards };
}

for (const [routeName, body] of ROUTES) {
    test(`legitimate: ${routeName} pays an ordinary confirmed account`, async () => {
        const { res, awards } = await call(routeName, body, world(ordinary), ordinary);
        assert.equal(res.statusCode, 200);
        assert.equal(awards.length, 1, JSON.stringify(res.body));
        assert.equal(awards[0].p_user_id, USER);
        assert.equal(res.body.success, true);
    });

    test(`legitimate: ${routeName} pays the fast local-JWT user after reading its auth record`, async () => {
        const { awards } = await call(routeName, body, world(ordinary), localJwtOf(ordinary));
        assert.equal(awards.length, 1);
    });

    test(`legitimate: ${routeName} pays a Reddit-route account that proved its mailbox by the mailed link`, async () => {
        const { awards } = await call(routeName, body, world(redditUnproven, { emailVerified: true }), localJwtOf(redditUnproven));
        assert.equal(awards.length, 1);
    });

    test(`restricted: ${routeName} pays nothing to a Reddit-route account nobody proved`, async () => {
        for (const tokenUser of [redditUnproven, localJwtOf(redditUnproven)]) {
            const { res, awards } = await call(routeName, body, world(redditUnproven), tokenUser);
            assert.equal(awards.length, 0, 'nothing reaches award_diamonds_v2');
            assert.equal(res.statusCode, 200);
            assert.equal(res.body.success, false);
            assert.equal(res.body.reason, 'not_eligible');
            assert.equal(res.body.awarded, 0);
        }
    });

    test(`restricted: ${routeName} pays nothing to an address that was never confirmed`, async () => {
        const { res, awards } = await call(routeName, body, world(neverConfirmed), localJwtOf(neverConfirmed));
        assert.equal(awards.length, 0);
        assert.equal(res.body.reason, 'not_eligible');
    });

    test(`restricted: ${routeName} pays nothing when the proof cannot be read`, async () => {
        const authDown = await call(routeName, body, world(ordinary, { failures: { 'auth.admin': 'down' } }), localJwtOf(ordinary));
        assert.equal(authDown.awards.length, 0);
        assert.equal(authDown.res.statusCode, 503);
        const profileDown = await call(routeName, body, world(ordinary, { failures: { profiles: 'timeout' } }), ordinary);
        assert.equal(profileDown.awards.length, 0);
        assert.equal(profileDown.res.statusCode, 503);
    });

    test(`restricted: ${routeName} still pays nothing to an account younger than 24 hours, or with no creation date`, async () => {
        const young = new Date(Date.now() - 60 * 60 * 1000).toISOString();
        const fresh = await call(routeName, body, world(ordinary, { createdAt: young }), ordinary);
        assert.equal(fresh.awards.length, 0);
        assert.equal(fresh.res.body.reason, 'not_eligible');
        const undated = await call(routeName, body, world({ ...ordinary, created_at: undefined }, { createdAt: null }), localJwtOf(ordinary));
        assert.equal(undated.awards.length, 0);
        assert.equal(undated.res.body.reason, 'not_eligible');
    });
}
