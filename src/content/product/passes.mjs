/**
 * What a VIP gate costs, in words a page may print.
 *
 * Small on purpose: a public page that quotes a pass price imports this file
 * and nothing else. The gate itself is FEATURE_CONFIG in
 * vendor/commander-shared/src/lib/gates/premiumFeatureGate.js, which loads the
 * database client and cannot be shipped to a public page, so the numbers are
 * held equal to it by __tests__/product-claims-follow-the-gates.law.test.mjs.
 * Changing a gate without this file fails that test.
 */
import { VIP_INTRO_OFFER } from '../../lib/store/vipIntroOffer.mjs';

export const PASS_HOURS = 24;
export const DAY_PASS_DIAMONDS = Object.freeze({
  bankroll_pro: 25,
  poker_near_me: 25,
  personal_assistant: 100,
  lives: 25,
  gto_training: 25,
  custom_avatar: 25,
  daily_unlock_all: 150,
});

/** "25 Diamonds Per 24 Hours" */
export const passPrice = (key) => `${DAY_PASS_DIAMONDS[key]} Diamonds Per ${PASS_HOURS} Hours`;
/** "VIP Or 25 Diamonds Per 24 Hours", for a table cell. */
export const vipOrPass = (key) => `VIP Or ${passPrice(key)}`;
/** "VIP Or A 24-Hour Pass For 25 Diamonds", for a sentence. */
export const vipOrPassSentence = (key) => `VIP Or A ${PASS_HOURS}-Hour Pass For ${DAY_PASS_DIAMONDS[key]} Diamonds`;

/** "$1 For The First Month, Then $20 A Month", from the checkout's own terms. */
export const VIP_MONTHLY_PRICE =
  `$${VIP_INTRO_OFFER.firstPeriodCents / 100} For The First Month, Then $${VIP_INTRO_OFFER.regularCents / 100} A Month`;

/** Training: levels a free account can play (LevelSelector.tsx). */
export const TRAINING_FREE_LEVELS = 3;
/** Trivia: diamonds charged by the database when a paid mode starts. VIP pays nothing. */
export const TRIVIA_ENTRY_DIAMONDS = 10;
