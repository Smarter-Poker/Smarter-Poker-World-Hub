/**
 * Count each partner payment once, the same way the partner profit scorecard
 * does: a taken-back payment is two ledger rows, dollars come from the credit
 * and Diamonds from the reversal.
 */
import { DIAMONDS_PER_USD } from './money.mjs';

export const OWNER_LEDGER_STATUSES = Object.freeze([
  'credited', 'held', 'daily_cap', 'below_one_diamond', 'screened_out', 'reversed', 'reversal_without_credit',
]);

const EARNED = new Set(['credited', 'held', 'daily_cap', 'below_one_diamond', 'reversed']);
const SUMS = Object.freeze([
  'paidUsd', 'takenBackUsd', 'unknownPayments', 'payments', 'screenouts', 'reversals', 'heldPayments',
  'diamondsGiven', 'consolationDiamonds', 'diamondsTakenBack', 'diamondsNotRecovered', 'diamondsHeld',
]);

const whole = (value) => Math.max(0, Math.floor(Number(value) || 0));
export const cents = (usd) => Math.round(usd * 100) / 100;
export const emptyLedgerSums = () => Object.fromEntries(SUMS.map((name) => [name, 0]));

export function finishLedgerSums(sums) {
  const netUsd = sums.paidUsd - sums.takenBackUsd;
  const diamondsCost = sums.diamondsGiven - sums.diamondsTakenBack + sums.diamondsHeld;
  return {
    ...sums,
    paidUsd: cents(sums.paidUsd),
    takenBackUsd: cents(sums.takenBackUsd),
    netUsd: cents(netUsd),
    diamondsCost,
    profitUsd: sums.unknownPayments > 0 ? null : cents(netUsd - diamondsCost / DIAMONDS_PER_USD),
    marginUsd: sums.unknownPayments > 0 ? null : cents(netUsd - diamondsCost / DIAMONDS_PER_USD),
  };
}

export function addLedgerRow(sums, row, refused) {
  const usd = Math.max(0, Number(row.payout_usd) || 0);
  if (row.kind === 'reversal') {
    if (row.status !== 'reversed') return;
    const debited = Math.abs(Math.trunc(Number(row.diamonds) || 0));
    const spent = whole(row.unrecovered_diamonds);
    sums.reversals += 1;
    sums.diamondsGiven += debited + spent;
    sums.diamondsTakenBack += debited;
    sums.diamondsNotRecovered += spent;
    return;
  }
  if (row.kind === 'credit' && EARNED.has(row.status)) {
    const diamonds = whole(row.diamonds);
    sums.payments += 1;
    sums.paidUsd += usd;
    if (row.status === 'reversed') {
      sums.takenBackUsd += usd;
      return;
    }
    if (refused.has(`${row.provider}|${row.transaction_id}`)) sums.takenBackUsd += usd;
    if (row.status === 'held') {
      sums.heldPayments += 1;
      sums.diamondsHeld += diamonds;
    } else {
      sums.diamondsGiven += diamonds;
    }
    if (usd === 0 && diamonds > 0) sums.unknownPayments += 1;
    return;
  }
  if (row.kind === 'screenout' && row.status === 'screened_out') {
    const diamonds = whole(row.diamonds);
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

export function refusedReversalKeys(rows) {
  return new Set((Array.isArray(rows) ? rows : [])
    .filter((row) => row?.status === 'reversal_without_credit')
    .map((row) => `${row.provider}|${row.reference_id}`));
}

export function sumLedgerRows(rows) {
  const list = (Array.isArray(rows) ? rows : []).filter((row) => row && typeof row === 'object');
  const refused = refusedReversalKeys(list);
  const sums = emptyLedgerSums();
  for (const row of list) addLedgerRow(sums, row, refused);
  return finishLedgerSums(sums);
}
