/**
 * Route audit WH-D2 (2026-12-10). POST /api/rewards/claim paid any catalog
 * action that was not `serverOnly` on the caller's word: no check that the
 * post, comment, follow, video or birthday existed. award_diamonds_v2 prices
 * and caps an award; it cannot know whether the action happened. A signed-in
 * account could collect the birthday bonus every day with a new targetId, and
 * every activity reward without the activity.
 *
 * The door now pays only the action it verifies itself (an easter egg, through
 * verifyEgg). These cases run the real handler against the real catalog.
 * Run: node --experimental-vm-modules --test __tests__/rewards-claim-pays-only-what-it-verifies.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRouteContext, loadModule, response, fakeSupabase } from './helpers/api-route-vm.mjs';

const USER = '33333333-3333-4333-8333-333333333333';
const account = { id: USER, email: 'player@example.com', email_confirmed_at: '2026-01-01T00:00:00Z', created_at: '2026-01-01T00:00:00Z', app_metadata: { provider: 'email' } };

async function claim(body, { eggVerified = false } = {}) {
    const awards = [];
    const db = fakeSupabase({
        authUsers: { [USER]: account },
        tables: { profiles: [{ id: USER, email_verified: true, created_at: '2026-01-01T00:00:00Z' }] },
    });
    const context = createRouteContext({
        process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'unit-test', NEXT_PUBLIC_SUPABASE_URL: 'https://fixture.invalid' } },
        Date, Intl, JSON, Object, Number, Set,
    });
    const catalog = await loadModule('src/config/diamondRewards.js', {}, context);
    const route = await loadModule('pages/api/rewards/claim.js', {
        supabaseServerClient: { createClient: () => db },
        apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {} } },
        apiErrorHandler: { reportApiError() {} },
        awardGuard: { safeAward: async (_client, args) => { awards.push(args); return { ok: true, data: { success: true, awarded: 5, reason: 'ok' } }; } },
        eggVerifiers: { createEggContext: () => ({}), verifyEgg: async () => ({ verified: eggVerified, reason: eggVerified ? 'ok' : 'not_met' }) },
        diamondRewards: catalog,
    }, context);
    const res = response();
    await route.namespace.default({ method: 'POST', headers: { authorization: 'Bearer local-test-token' }, body }, res);
    return { res, awards, catalog: catalog.namespace };
}

test('restricted: the birthday bonus is not paid on the caller\'s word, whatever targetId is sent', async () => {
    for (const targetId of [undefined, 'day-1', 'day-2']) {
        const { res, awards } = await claim({ actionKey: 'birthday', ...(targetId ? { targetId } : {}) });
        assert.equal(awards.length, 0, 'nothing reaches award_diamonds_v2');
        assert.equal(res.statusCode, 200);
        assert.equal(res.body.success, false);
        assert.equal(res.body.awarded, 0);
        assert.equal(res.body.reason, 'not_eligible');
    }
});

test('restricted: no activity reward is paid without the activity', async () => {
    const proofRouted = [
        'daily_login', 'daily_trivia_challenge', 'video_watch', 'video_favorite', 'social_post', 'share_content',
        'strategy_comment', 'reaction', 'follow', 'venue_review', 'profile_complete', 'profile_pic', 'hendonmob_link',
        'gto_chart_study', 'hand_of_the_day', 'first_training_session', 'training_level_complete',
    ];
    for (const actionKey of proofRouted) {
        const { res, awards, catalog } = await claim({ actionKey, targetId: 'anything-the-caller-likes' });
        assert.ok(catalog.getReward(actionKey), `${actionKey} is a real catalog action`);
        assert.equal(awards.length, 0, `${actionKey}: nothing is awarded`);
        assert.equal(res.body.reason, 'not_eligible', actionKey);
    }
});

test('restricted: every catalog action other than a verified easter egg is refused by this door', async () => {
    const { catalog } = await claim({ actionKey: 'birthday' });
    const keys = Object.keys(catalog.REWARDS);
    assert.ok(keys.length >= 40, `the real catalog is loaded (${keys.length} actions)`);
    for (const actionKey of keys.filter(key => key !== 'easter_egg')) {
        const { awards, res } = await claim({ actionKey, targetId: 'x' });
        assert.equal(awards.length, 0, `${actionKey}: nothing is awarded`);
        assert.equal(res.body.success, false, actionKey);
    }
});

test('legitimate: an easter egg the server verifies is still paid, at the catalog amount', async () => {
    const probe = await claim({ actionKey: 'birthday' });
    const egg = Object.values(probe.catalog.EASTER_EGGS).find(candidate => candidate.verifiable !== false);
    assert.ok(egg, 'the catalog has a verifiable egg');
    const { res, awards } = await claim({ actionKey: 'easter_egg', targetId: egg.key }, { eggVerified: true });
    assert.equal(res.statusCode, 200);
    assert.equal(awards.length, 1);
    assert.equal(awards[0].p_user_id, USER, 'the award is for the verified caller');
    assert.equal(awards[0].p_action_key, 'easter_egg');
    assert.equal(awards[0].p_metadata.egg_diamonds, egg.diamonds, 'the amount is the catalog amount');
});

test('restricted: an easter egg the server cannot verify is not paid', async () => {
    const probe = await claim({ actionKey: 'birthday' });
    const egg = Object.values(probe.catalog.EASTER_EGGS).find(candidate => candidate.verifiable !== false);
    const { res, awards } = await claim({ actionKey: 'easter_egg', targetId: egg.key }, { eggVerified: false });
    assert.equal(awards.length, 0);
    assert.equal(res.body.reason, 'not_eligible');
});

test('legitimate: the dedicated reward routes still exist for the actions this door no longer pays', async () => {
    const { readFileSync } = await import('node:fs');
    const routes = {
        birthday: 'birthday-reward.js', follow: 'follow.js', strategy_comment: 'comment.js', social_post: 'social-post.js',
        reaction: 'reaction.js', share_content: 'share.js', video_watch: 'video-watch.js', video_favorite: 'video-favorite.js',
        venue_review: 'venue-review.js', profile_complete: 'profile-complete.js', profile_pic: 'profile-pic.js',
        hendonmob_link: 'hendonmob-link.js', daily_login: 'daily-login.js', daily_trivia_challenge: 'daily-trivia.js',
    };
    for (const [actionKey, file] of Object.entries(routes)) {
        const source = readFileSync(new URL(`../pages/api/rewards/${file}`, import.meta.url), 'utf8');
        assert.ok(source.includes(`const ACTION_KEY = '${actionKey}'`), `${file} awards ${actionKey} after its own check`);
    }
});
