import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * EVERY REWARD AN ENGINE BREAK REFUSES HAS SOMETHING THAT ASKS AGAIN (2026-12-24).
 *
 * drahma86 verified a phone inside the 4 AM engine break. The chip door answered
 * 'frozen', which was right, and nothing ever asked again. The signup chips are
 * now settled when the player opens the app (Club Arena,
 * tests/signup-chips-survive-a-freeze.law.test.ts). The other three rewards are
 * asked for again from here; this keeps each of those second askers in place.
 */
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '');
const hourly = read('pages/api/cron/signup-welcome-back.js');

test('the ad offer and the invite offer are asked for again every hour', () => {
    assert.match(hourly, /await runKingsClubAdOfferSweep\(sb/);
    assert.match(hourly, /await runKingsClubInviteOffers\(sb/);

    const sweep = read('src/lib/acquisition/kingsClubAdOfferPayout.mjs');
    const pending = sweep.slice(sweep.indexOf("from('club_invite_promo_offers')", sweep.indexOf('fn_expire_kings_club_ad_promo_tickets')));
    assert.match(pending.slice(0, 400), /\.eq\('status', 'pending'\)/);
    assert.match(pending.slice(0, 2500), /attemptKingsClubAdOfferAutoPayout\(/);

    // Null asks for every player, not only the one who happens to be here.
    assert.match(read('src/lib/acquisition/kingsClubInviteOffers.mjs'),
        /rpc\('fn_claim_club_invite_chip_offers', \{\s*p_user_id: null/);
});

test('a refused payout is never written down as the final answer', () => {
    const sweep = read('src/lib/acquisition/kingsClubAdOfferPayout.mjs');
    assert.doesNotMatch(sweep, /(?:auto_payout_status|status):\s*'frozen'/);
});

test('a paid VIP renewal is asked for again every day until its chips arrive', () => {
    assert.match(read('pages/api/cron/vip-stipend.js'), /await redriveOwedVipRenewalChips\(supabase/);
});
