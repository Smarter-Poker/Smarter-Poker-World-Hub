/**
 * Reddit welcome chips and the Arena invite loop.
 * Grant idempotency, first-touch attribution, and referral abuse guards.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
    REDDIT_WELCOME_BANNER,
    REDDIT_WELCOME_CHIPS,
    REDDIT_CHALLENGE_TARGET_CHIPS,
    REDDIT_CHALLENGE_BONUS_CHIPS,
    accountQualifiesForRedditWelcome,
    isRedditOfferToken,
    redditGrantKey,
    redditOfferApplies,
    redditWelcomeMetadata,
} from '../src/lib/growth/redditWelcome.mjs';
import {
    ARENA_INVITE_BANNER,
    REFERRAL_BONUS_CHIPS,
    evaluateReferral,
    firstHandQualifies,
    inviteCodeForUser,
    isArenaInviteCode,
    readArenaInvite,
    referralGrantKeys,
    rememberArenaInvite,
    sameAccount,
} from '../src/lib/growth/arenaReferral.mjs';
import { settleGrant } from '../src/lib/growth/grantPlayChips.mjs';

const REFERRER = '11111111-1111-4111-8111-111111111111';
const FRIEND = '22222222-2222-4222-8222-222222222222';
const OTHER = '33333333-3333-4333-8333-333333333333';

function memoryStore() {
    const rows = new Map();
    let disburseCalls = 0;
    return {
        rows,
        get calls() { return disburseCalls; },
        async get(key) { return rows.get(key) || null; },
        async insert(row) {
            if (rows.has(row.idempotencyKey)) return { duplicate: true };
            const stored = { ...row };
            rows.set(row.idempotencyKey, stored);
            return { row: stored };
        },
        async mark(key, patch) {
            const row = rows.get(key);
            if (row) Object.assign(row, patch);
        },
        async disburse() {
            disburseCalls += 1;
            return { success: true };
        },
    };
}

test('reddit attribution accepts utm, ref, promo code, and saved first touch', () => {
    assert.equal(redditOfferApplies({ query: { utm_source: 'reddit' } }), true);
    assert.equal(redditOfferApplies({ query: { utm_source: ['Reddit'] } }), true);
    assert.equal(redditOfferApplies({ query: { ref: 'reddit' } }), true);
    assert.equal(redditOfferApplies({ query: { promo: 'REDDIT' } }), true);
    assert.equal(redditOfferApplies({ query: { code: ' reddit ' } }), true);
    assert.equal(redditOfferApplies({ promoCode: 'Reddit' }), true);
    assert.equal(redditOfferApplies({ firstTouch: { acquisition_utm_source: 'reddit' } }), true);
    assert.equal(redditOfferApplies({ query: { utm_source: 'linkedin' }, firstTouch: { acquisition_utm_source: 'reddit' } }), true);
    assert.equal(redditOfferApplies({ query: { utm_source: 'linkedin' } }), false);
    assert.equal(redditOfferApplies({ query: { ref: '12345' } }), false);
    assert.equal(redditOfferApplies({ promoCode: 'WELCOME50' }), false);
    assert.equal(isRedditOfferToken('reddit-founder'), false);
    assert.deepEqual(redditWelcomeMetadata({ query: { ref: 'reddit' } }), { growth_reddit_welcome: '1' });
    assert.deepEqual(redditWelcomeMetadata({ query: { utm_source: 'google' } }), {});
});

test('a reddit account qualifies once from metadata and nobody else does', () => {
    assert.equal(accountQualifiesForRedditWelcome({ growth_reddit_welcome: '1' }), true);
    assert.equal(accountQualifiesForRedditWelcome({ acquisition_utm_source: 'reddit' }), true);
    assert.equal(accountQualifiesForRedditWelcome({ promo_code: 'REDDIT' }), true);
    assert.equal(accountQualifiesForRedditWelcome({ acquisition_utm_source: 'linkedin', growth_reddit_welcome: '0' }), false);
    assert.equal(accountQualifiesForRedditWelcome(null), false);
    assert.equal(redditGrantKey(FRIEND), `reddit_welcome:${FRIEND}`);
    assert.equal(REDDIT_WELCOME_CHIPS, 25);
    assert.equal(REDDIT_CHALLENGE_TARGET_CHIPS, 1000);
    assert.equal(REDDIT_CHALLENGE_BONUS_CHIPS, 2500);
    assert.equal(REDDIT_WELCOME_BANNER, 'Start With 25 Free Chips. Grow Those Chips To 1,000 Through Play To Earn A 2,500-Chip Bonus.');
});

test('an arena referral grant pays once and a retry does not disburse again', async () => {
    const store = memoryStore();
    const claim = {
        userId: FRIEND,
        amount: REFERRAL_BONUS_CHIPS,
        source: 'arena_referral_referee',
        idempotencyKey: referralGrantKeys(REFERRER, FRIEND).referee,
    };
    const first = await settleGrant(store, claim);
    const second = await settleGrant(store, claim);
    assert.equal(first.granted, true);
    assert.equal(first.duplicate, false);
    assert.equal(first.status, 'posted');
    assert.equal(second.granted, false);
    assert.equal(second.duplicate, true);
    assert.equal(store.calls, 1);
    assert.equal(store.rows.size, 1);
    assert.equal(store.rows.get(claim.idempotencyKey).amount, REFERRAL_BONUS_CHIPS);
});

test('Reddit uses the shared signup receipt and cannot fund a second grant', () => {
    const installed = readFileSync(new URL('../supabase/migrations/20261206044126_reddit_signup_single_award.sql', import.meta.url), 'utf8');
    const welcome = installed.split('$function$;')[0];
    assert.match(welcome, /v_award := public\.fn_ca_signup_bonus\(p_user\)/);
    assert.doesNotMatch(welcome, /fn_promo_disburse|fn_growth_apply_play_grant/);
    assert.match(welcome, /\(v_award->>'amount'\)::numeric, 0\) > 25/);
    assert.match(installed, /growth_no_separate_reddit_signup_payment CHECK \(source <> 'reddit_welcome'\)/);
    assert.match(installed, /signup_award_maximum_25 CHECK \(status <> 'awarded'.*amount <= 25/);
    assert.match(installed, /VALIDATE CONSTRAINT signup_award_maximum_25/);
});

test('a grant that cannot find a club wallet stays pending and retries the same row', async () => {
    const store = memoryStore();
    store.disburse = async () => ({ success: false, error: 'not_in_club' });
    let calls = 0;
    const original = store.disburse;
    store.disburse = async () => {
        calls += 1;
        if (calls === 1) return original();
        return { success: true };
    };
    const claim = {
        userId: FRIEND,
        amount: 1000,
        source: 'arena_referral_referee',
        idempotencyKey: referralGrantKeys(REFERRER, FRIEND).referee,
    };
    const pending = await settleGrant(store, claim);
    const posted = await settleGrant(store, claim);
    assert.equal(pending.pending, true);
    assert.equal(pending.status, 'pending_club');
    assert.equal(posted.granted, true);
    assert.equal(store.rows.size, 1);
    assert.equal(calls, 2);
});

test('referrals accept distinct players at every volume and refuse self and duplicate invites', () => {
    const open = {
        referrerId: REFERRER,
        refereeId: FRIEND,
        refereeAlreadyClaimed: false,
    };
    assert.equal(evaluateReferral(open).reason, 'accepted');
    assert.equal(evaluateReferral({ ...open, refereeId: REFERRER.toUpperCase() }).reason, 'self_referral');
    assert.equal(sameAccount(REFERRER, REFERRER.toUpperCase()), true);
    assert.equal(evaluateReferral({ ...open, refereeAlreadyClaimed: true }).reason, 'already_referred');
    for (let i = 1; i <= 100; i += 1) {
        const refereeId = `22222222-2222-4222-8222-${String(i).padStart(12, '0')}`;
        assert.equal(evaluateReferral({ ...open, refereeId }).reason, 'accepted');
    }
    assert.equal(evaluateReferral({ ...open, referrerId: 'not-a-user' }).reason, 'invalid_account');
    const keys = referralGrantKeys(REFERRER, FRIEND);
    const other = referralGrantKeys(OTHER, FRIEND);
    assert.equal(keys.referee, other.referee, 'one new account has one referee reward key');
    assert.notEqual(keys.referrer, referralGrantKeys(REFERRER, OTHER).referrer);
    assert.equal(firstHandQualifies(true), true);
    assert.equal(firstHandQualifies(false), false);
    assert.equal(REFERRAL_BONUS_CHIPS, 1000);
});

test('arena invite codes are stable, eight characters, and distinct from club invites', () => {
    const code = inviteCodeForUser(REFERRER);
    assert.equal(code, inviteCodeForUser(REFERRER));
    assert.equal(isArenaInviteCode(code), true);
    assert.equal(code.length, 8);
    assert.equal(inviteCodeForUser('nope'), null);
    assert.equal(isArenaInviteCode('AB12CD'), false);
    assert.equal(isArenaInviteCode('ABCDEFG'), false);
    const storage = new Map();
    const fake = {
        getItem: (k) => (storage.has(k) ? storage.get(k) : null),
        setItem: (k, v) => storage.set(k, v),
    };
    assert.equal(rememberArenaInvite('NOT-A-CODE', fake), null);
    assert.equal(rememberArenaInvite(code.toUpperCase(), fake), code);
    assert.equal(readArenaInvite(fake), code);
});

test('signup, the arena card, and the migration wire the offer without a cash value', () => {
    const signup = readFileSync(new URL('../pages/auth/signup.js', import.meta.url), 'utf8');
    const callback = readFileSync(new URL('../pages/auth/callback.js', import.meta.url), 'utf8');
    const card = readFileSync(new URL('../src/components/growth/InviteFriendsCard.jsx', import.meta.url), 'utf8');
    const page = readFileSync(new URL('../pages/hub/poker-arena.js', import.meta.url), 'utf8');
    const landing = readFileSync(new URL('../pages/r/[code].js', import.meta.url), 'utf8');
    const sql = readFileSync(new URL('../supabase/migrations/20261203070000_growth_reddit_welcome_and_arena_referral.sql', import.meta.url), 'utf8');
    // 2026-12-10 (W2-D): settlement runs from the signed-in arena-referral
    // route; the legacy hand-history POST that also settled it is retired.
    const settle = readFileSync(new URL('../pages/api/growth/arena-referral.js', import.meta.url), 'utf8');
    const menu = readFileSync(new URL('../src/config/hamburgerMenus.js', import.meta.url), 'utf8');

    assert.match(signup, /RedditWelcomeBanner/);
    assert.match(signup, /isRedditOfferToken/);
    assert.match(signup, /redeemGrowthOffers/);
    assert.match(signup, /arena_invite_code/);
    assert.match(callback, /redeemGrowthOffers/);
    assert.match(card, /data-invite-friends-card/);
    assert.match(card, /Copy Invite Link/);
    assert.match(card, /Successful Invites/);
    assert.match(page, /InviteFriendsCard/);
    assert.match(landing, /rememberArenaInvite/);
    assert.match(settle, /settleArenaReferrals\(supabase, user\.id, token\)/);
    assert.match(menu, /Invite Friends', '\/hub\/poker-arena'/);

    assert.match(sql, /ENABLE ROW LEVEL SECURITY/);
    assert.match(sql, /fn_promo_disburse/);
    assert.match(sql, /self_referral/);
    assert.match(sql, /already_referred/);
    const binding = readFileSync(new URL('../supabase/migrations/20261206202614_unlimited_arena_player_invites.sql', import.meta.url), 'utf8');
    assert.match(binding, /ON CONFLICT \(referee_id\) DO NOTHING/);
    assert.match(binding, /'self_referral'/);
    assert.doesNotMatch(binding, /'daily_cap'|COUNT\s*\(/i);
    assert.doesNotMatch(card, /per day|dailyCap/i);
    assert.match(sql, /reddit_founder/);
    assert.match(sql, /fn_sp_player_has_played/);
    assert.match(sql, /1000/);
    assert.match(sql, /growth_reddit_welcome/);
    assert.doesNotMatch(sql, /1 chip = \$1/i);

    const growthFiles = [signup, card, page, landing, sql, ARENA_INVITE_BANNER, REDDIT_WELCOME_BANNER];
    for (const src of growthFiles) {
        assert.doesNotMatch(src, /1 chip = \$1/i);
        assert.doesNotMatch(src, /\$\d/);
    }
});
