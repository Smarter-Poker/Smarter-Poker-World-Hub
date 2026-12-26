/**
 * What each partner paid us against the Diamonds players were given for it, for
 * `/api/admin/micro-task-health` and `/admin/micro-task-health`.
 *
 * How offerwall_ledger records a payment (fn_offerwall_settle):
 *   credit     credited           partner paid, player paid
 *              held               partner paid, player paid at release_at
 *              daily_cap,
 *              below_one_diamond  partner paid, player got nothing
 *              reversed           the partner took this payment back later
 *   screenout  screened_out       `diamonds` is what the partner paid for plus our consolation
 *   reversal   reversed           points at that credit by reference_id. `diamonds` is what
 *                                 left the player (negative), `unrecovered_diamonds` what they
 *                                 had already spent. Both are 0 when the reward was still held.
 *              reversal_without_credit   nothing was debited
 * One taken-back payment is therefore TWO rows with status 'reversed'. Dollars are
 * read from the credit and Diamonds from the reversal, so each is counted once.
 */
import { DIAMONDS_PER_USD, readShare } from '../money.mjs';
import { SURVEY_REWARD_DIAMONDS } from '../../playerSurvey/constants.mjs';
import { MICRO_TASK_PROVIDERS } from './registry.mjs';

export const PNL_LEDGER_STATUSES = Object.freeze([
  'credited', 'held', 'daily_cap', 'below_one_diamond', 'screened_out', 'reversed', 'reversal_without_credit',
]);

const EARNED = new Set(['credited', 'held', 'daily_cap', 'below_one_diamond', 'reversed']);
const SUMS = Object.freeze([
  'paidUsd', 'takenBackUsd', 'unknownPayments', 'payments', 'screenouts', 'reversals', 'heldPayments',
  'diamondsGiven', 'consolationDiamonds', 'diamondsTakenBack', 'diamondsNotRecovered', 'diamondsHeld',
]);

const whole = (value) => Math.max(0, Math.floor(Number(value) || 0));
const cents = (usd) => Math.round(usd * 100) / 100;
const emptySums = () => Object.fromEntries(SUMS.map((name) => [name, 0]));

/** Dollars left after the Diamonds players keep, and those promised but still held. */
function finish(sums) {
  const netUsd = sums.paidUsd - sums.takenBackUsd;
  const diamondsCost = sums.diamondsGiven - sums.diamondsTakenBack + sums.diamondsHeld;
  return {
    ...sums,
    paidUsd: cents(sums.paidUsd),
    takenBackUsd: cents(sums.takenBackUsd),
    netUsd: cents(netUsd),
    diamondsCost,
    // A payment with no dollar amount makes the income, and so the profit, unknown.
    profitUsd: sums.unknownPayments > 0 ? null : cents(netUsd - diamondsCost / DIAMONDS_PER_USD),
  };
}

export function buildMicroTaskPnlScorecard({
  ledgerRows = [],
  surveyRows = null,
  referralChipRows = null,
  env = {},
} = {}) {
  const buckets = new Map(MICRO_TASK_PROVIDERS.map((provider) => [provider.id, emptySums()]));
  const bucketOf = (provider) => {
    const key = String(provider || 'unknown').trim().toLowerCase() || 'unknown';
    if (!buckets.has(key)) buckets.set(key, emptySums());
    return buckets.get(key);
  };
  const rows = (Array.isArray(ledgerRows) ? ledgerRows : []).filter((row) => row && typeof row === 'object');
  const refused = new Set(rows.filter((row) => row.status === 'reversal_without_credit')
    .map((row) => `${row.provider}|${row.reference_id}`));

  for (const row of rows) {
    const sums = bucketOf(row.provider);
    const usd = Math.max(0, Number(row.payout_usd) || 0);
    if (row.kind === 'reversal') {
      if (row.status !== 'reversed') continue;
      const debited = Math.abs(Math.trunc(Number(row.diamonds) || 0));
      const spent = whole(row.unrecovered_diamonds);
      sums.reversals += 1;
      // The credit it answers no longer says 'credited', so what was given is told here.
      sums.diamondsGiven += debited + spent;
      sums.diamondsTakenBack += debited;
      sums.diamondsNotRecovered += spent;
    } else if (row.kind === 'credit' && EARNED.has(row.status)) {
      const diamonds = whole(row.diamonds);
      sums.payments += 1;
      sums.paidUsd += usd;
      if (row.status === 'reversed') {
        sums.takenBackUsd += usd;
        continue;
      }
      // Taken back after it paid the player nothing: settle has no credit to mark.
      if (refused.has(`${row.provider}|${row.transaction_id}`)) sums.takenBackUsd += usd;
      if (row.status === 'held') {
        sums.heldPayments += 1;
        sums.diamondsHeld += diamonds;
      } else {
        sums.diamondsGiven += diamonds;
      }
      if (usd === 0 && diamonds > 0) sums.unknownPayments += 1;
    } else if (row.kind === 'screenout' && row.status === 'screened_out') {
      const diamonds = whole(row.diamonds);
      // Rows written before the split was stored: with no partner money, all of it was ours.
      const consolation = row.awarded_consolation === null || row.awarded_consolation === undefined
        ? (usd === 0 ? diamonds : 0)
        : Math.min(diamonds, whole(row.awarded_consolation));
      sums.screenouts += 1;
      sums.paidUsd += usd;
      if (refused.has(`${row.provider}|${row.transaction_id}`)) sums.takenBackUsd += usd;
      sums.diamondsGiven += diamonds;
      sums.consolationDiamonds += consolation;
      if (usd === 0 && diamonds > consolation) sums.unknownPayments += 1;
    }
  }

  const all = emptySums();
  const byProvider = [...buckets].map(([provider, sums]) => {
    for (const name of SUMS) all[name] += sums[name];
    const name = MICRO_TASK_PROVIDERS.find((item) => item.id === provider)?.name || provider;
    return { provider, name, playerShare: readShare(env, provider), ...finish(sums) };
  });

  // Not a partner: nobody pays us for it, so its Diamonds are all cost.
  let survey = null;
  if (Array.isArray(surveyRows)) {
    const rewarded = surveyRows.filter((row) => Boolean(row?.rewarded_at) || row?.status === 'rewarded').length;
    const diamondsPaid = rewarded * SURVEY_REWARD_DIAMONDS;
    survey = {
      completedCount: surveyRows.filter((row) => Boolean(row?.completed_at)).length,
      rewardedCount: rewarded,
      diamondsPaid,
      costUsd: cents(diamondsPaid / DIAMONDS_PER_USD),
      referralAwardsCount: Array.isArray(referralChipRows) ? referralChipRows.length : null,
      referralChipsPaid: Array.isArray(referralChipRows)
        ? cents(referralChipRows.reduce((sum, row) => sum + Math.max(0, Number(row?.chips) || 0), 0)) : null,
    };
  }
  return { totals: finish(all), byProvider, survey };
}
