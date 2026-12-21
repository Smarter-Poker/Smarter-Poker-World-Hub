import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { VIP_SIGNUP_PROMO_COPY } from '../src/lib/store/vipSignupPromo.mjs';
import { parseVipIntroOfferStatus } from '../src/lib/store/vipIntroPrompt.mjs';

const ROOT = new URL('../', import.meta.url);
const read = (path) => readFile(new URL(path, ROOT), 'utf8');

test('parseVipIntroOfferStatus parses active Bankroll Challenge 1,000 -> 1,500 confirmation metadata', () => {
  const active1000 = parseVipIntroOfferStatus(true, {
    success: true,
    introOffer: {
      eligible: true,
      bankrollChallenge: {
        active: true,
        requiresTargetIncreaseConfirmation: true,
        currentTarget: 1000,
        newTarget: 1500,
        bonusAmount: 2500,
        promoDiamonds: 500,
        promoChips: 25,
      },
    },
  });
  assert.equal(active1000.eligible, true);
  assert.deepEqual(active1000.bankrollChallenge, {
    active: true,
    requiresTargetIncreaseConfirmation: true,
    currentTarget: 1000,
    newTarget: 1500,
    bonusAmount: 2500,
    promoDiamonds: 500,
    promoChips: 25,
  });
  assert.equal(Object.isFrozen(active1000.bankrollChallenge), true);

  const withoutChallenge = parseVipIntroOfferStatus(true, {
    success: true,
    introOffer: {
      eligible: true,
      bankrollChallenge: null,
    },
  });
  assert.equal(withoutChallenge.eligible, true);
  assert.equal(withoutChallenge.bankrollChallenge, null);
});

test('VIP status, checkout session API, storefront modal, and Preflop upsell enforce pre-acceptance 1,500 target confirmation', async () => {
  const [statusRoute, checkoutRoute, storePage, preflopUpsell] = await Promise.all([
    read('pages/api/store/vip-membership-status.js'),
    read('pages/api/store/create-checkout-session.js'),
    read('pages/hub/diamond-store.js'),
    read('src/components/memory-games/PreflopVipUpsell.jsx'),
  ]);

  // 1. VIP copy defines the explicit pre-acceptance notification and buttons with zero banned dashes.
  assert.ok(VIP_SIGNUP_PROMO_COPY.bankrollChallengeTitle.includes('1,500'));
  assert.ok(VIP_SIGNUP_PROMO_COPY.bankrollChallengeNotice.includes('500 Diamonds'));
  assert.ok(VIP_SIGNUP_PROMO_COPY.bankrollChallengeNotice.includes('25 More Chips'));
  assert.ok(VIP_SIGNUP_PROMO_COPY.bankrollChallengeDetail.includes('1,000 To 1,500 Chips'));
  assert.doesNotMatch(
    Object.values(VIP_SIGNUP_PROMO_COPY).join(' '),
    /[—–]/
  );

  // 2. vip-membership-status reads ca_bankroll_challenge_entries and exposes bankrollChallenge on introOffer.
  assert.match(statusRoute, /\.from\('ca_bankroll_challenge_entries'\)/);
  assert.match(statusRoute, /requiresTargetIncreaseConfirmation:\s*challengeTarget === 1000 && introDecision\.eligible === true/);
  assert.match(statusRoute, /bankrollChallenge,/);

  // 3. create-checkout-session refuses an unconfirmed active 1,000 Bankroll Challenge BEFORE consuming allowance or claiming a session.
  const challengeGateIdx = checkoutRoute.indexOf("code: 'BANKROLL_CHALLENGE_VIP_CONFIRMATION_REQUIRED'");
  const allowanceIdx = checkoutRoute.indexOf('consumeVipIntroCheckoutAllowance(', challengeGateIdx);
  const claimIdx = checkoutRoute.indexOf("'claim_vip_subscription_checkout'", challengeGateIdx);
  assert.ok(challengeGateIdx > 0, 'checkout route must enforce BANKROLL_CHALLENGE_VIP_CONFIRMATION_REQUIRED');
  assert.ok(allowanceIdx > challengeGateIdx, 'confirmation gate must run before consuming checkout allowance');
  assert.ok(claimIdx > challengeGateIdx, 'confirmation gate must run before claiming a VIP checkout lease');
  assert.match(checkoutRoute, /req\.headers\['x-vip-bankroll-challenge-1500'\] !== checkoutRequestId/);

  // 4. Storefront notifies the player inline AND opens an accessible confirmation dialog before starting Stripe Checkout.
  assert.match(storePage, /data-vip-bankroll-challenge-notice=""/);
  assert.match(storePage, /data-vip-bankroll-challenge-dialog=""/);
  assert.match(storePage, /'X-VIP-Bankroll-Challenge-1500': checkoutRequestId/);
  assert.match(storePage, /error\?\.code === 'BANKROLL_CHALLENGE_VIP_CONFIRMATION_REQUIRED'/);

  // 5. PreflopVipUpsell routes active Bankroll Challenge players to /hub/vip-membership/monthly so they always see and confirm the notice first.
  assert.match(preflopUpsell, /requiresBankrollChallengeConfirm/);
  assert.match(preflopUpsell, /'BANKROLL_CHALLENGE_VIP_CONFIRMATION_REQUIRED'/);
  assert.match(preflopUpsell, /\/hub\/vip-membership\/monthly/);
});
