/**
 * COURSE 2 NUMBERS, COMPUTED.
 * ===========================================================================
 * Pure helpers for the figures Poker Academy Course 2 (Days 31-60) quotes:
 * bankroll sizes from a target risk of ruin, how wide a measured win rate or
 * a player statistic really is, the rake a table pays per 100 hands, the
 * chance of a run of tournaments without a cash, and pot-limit raise sizes.
 * Lessons and graded questions interpolate these values instead of typing
 * numbers by hand. Shared figures (risk of ruin, sample outcomes, ICM,
 * combos, pot odds) come from ./pokerMath.js.
 *
 * No imports from the app, no IO, no clock. Checked by
 * __tests__/academy-course2-content.test.mjs against values worked by hand.
 * ===========================================================================
 */

import { choose, combosWithDead } from './pokerMath.js';

/** 1.96: the z value for a two-sided 95% interval. */
export const Z95 = 1.96;

/**
 * Bankroll in big blinds that keeps the risk of ruin at `risk`, under the
 * same diffusion model as pokerMath.riskOfRuin: risk = exp(-2 w B / s^2),
 * so B = -s^2 ln(risk) / (2 w). Infinite when the win rate is not positive.
 */
export function bankrollForRiskOfRuin(winRatePer100, sdPer100, risk) {
  if (!(winRatePer100 > 0)) return Infinity;
  return (-(sdPer100 * sdPer100) * Math.log(risk)) / (2 * winRatePer100);
}

/** An amount expressed in buy-ins of `buyIn` (same unit). */
export function inBuyIns(amount, buyIn) {
  return amount / buyIn;
}

/**
 * The 95% range for a true win rate after `hands` hands, given the measured
 * win rate and standard deviation per 100 hands: measured +/- 1.96 s / sqrt(hands / 100).
 */
export function winRateInterval(measuredPer100, sdPer100, hands) {
  const halfWidth = (Z95 * sdPer100) / Math.sqrt(hands / 100);
  return { low: measuredPer100 - halfWidth, high: measuredPer100 + halfWidth, halfWidth };
}

/**
 * Margin of error (95%) of a percentage statistic such as VPIP measured over
 * `chances` opportunities: 1.96 * sqrt(p (1 - p) / n).
 */
export function statMarginOfError(share, chances) {
  return Z95 * Math.sqrt((share * (1 - share)) / chances);
}

/**
 * Rake a table pays per 100 hands in big blinds, in total and per seat on
 * average, when the house takes `rakePerHand` on average.
 */
export function rakePer100Hands(rakePerHand, bigBlind, players) {
  const table = (rakePerHand * 100) / bigBlind;
  return { table, perPlayer: table / players };
}

/** Share of a tournament entry that goes to the house: fee / (prize-pool part + fee). */
export function entryFeeShare(prizePoolPart, fee) {
  return fee / (prizePoolPart + fee);
}

/** Chance of `events` entries in a row without a cash at an in-the-money rate of `itmRate`. */
export function chanceOfNoCash(itmRate, events) {
  return (1 - itmRate) ** events;
}

/** Win or loss per hour. */
export function hourlyRate(net, hours) {
  return net / hours;
}

/** Big blinds won or lost per 100 hands. */
export function bbPer100(netBigBlinds, hands) {
  return (netBigBlinds * 100) / hands;
}

/**
 * Pot-limit maximum raise, stated as the total "raise to" amount. `pot` is
 * every chip in the middle including all bets on this street (the bet faced
 * included); `facingBetTo` is the amount to match; `alreadyIn` is what you
 * have already put in on this street (a posted blind, an earlier bet). You
 * may call, then raise by the size of the pot after your call.
 */
export function potLimitMaxRaiseTo(pot, facingBetTo, alreadyIn = 0) {
  const toCall = facingBetTo - alreadyIn;
  return facingBetTo + pot + toCall;
}

/** Distinct starting hands of `cards` cards from one deck. */
export function startingHands(cards) {
  return choose(52, cards);
}

/** Omaha: two of four hole cards with three of five board cards. */
export function omahaShowdownHands() {
  return choose(4, 2) * choose(5, 3);
}

/**
 * Combinations in a range written as hand classes ('QQ', 'AKs', 'AQo', 'AK'),
 * after removing cards known to be elsewhere (board or your own hand).
 */
export function rangeCombos(hands, dead = []) {
  return hands.reduce((sum, hand) => sum + combosWithDead(hand, dead), 0);
}

/** Unseen cards after the flop in Omaha: 52 minus four hole cards and three board cards. */
export const OMAHA_UNSEEN_ON_FLOP = 45;

/** Chance to hit one of `outs` on the next card from `unseen` cards. */
export function hitNextCard(outs, unseen) {
  return outs / unseen;
}

/** Chance to hit at least one of `outs` over two cards from `unseen` cards (turn and river). */
export function hitByRiverFrom(outs, unseen) {
  return 1 - ((unseen - outs) / unseen) * ((unseen - 1 - outs) / (unseen - 1));
}
