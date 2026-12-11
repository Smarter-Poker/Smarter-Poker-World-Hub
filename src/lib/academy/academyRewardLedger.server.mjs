/**
 * POKER ACADEMY: DIAMOND REWARD RECEIPTS, LEDGER RECONCILIATION AND COLLECTION
 * ===========================================================================
 * An Academy reward is earned when the server records its receipt
 * (academy_milestones) for a verified pass. It is paid when
 * award_diamonds_v2 writes one diamond_transactions row under the reward's
 * deterministic reference (academyRewardCatalog.mjs). The reference is unique
 * per learner, so no lesson, test, test-out or graduation can pay twice.
 *
 * When the award is refused (the daily wallet cap, the per-day action limit,
 * the platform budget, an outage), the receipt stays at zero Diamonds with
 * the reason, and the reward stays earned. The learner collects it later
 * through POST /api/training/academy/rewards, which retries only the same
 * reference, inside whatever cap applies at that moment.
 *
 * When the payment landed but the receipt update was lost (the award answers
 * 'duplicate'), the ledger is the witness that was there: the receipt takes
 * the ledger amount and nothing is paid again.
 *
 * Reconciliation counts each reward once: one receipt, at most one ledger
 * reference. A paid reward is the ledger amount when the ledger holds it, else
 * the receipt amount, never the two added together.
 *
 * Server-only. Uses the service-role client passed in. Never writes a wallet
 * row itself; every credit goes through award_diamonds_v2.
 * ===========================================================================
 */

import {
  ACADEMY_BONUS_REWARDS,
  ACADEMY_PHASES,
  CAPSTONE_EXAM,
} from '../../content/academy/curriculum.js';
import { COURSE2_REWARDS } from '../../content/academy/course2/course2Curriculum.mjs';
import {
  ACADEMY_PAID_ELSEWHERE_REASONS,
  FIRST_WEEK_REWARD_KEY,
  academyRewardReference,
  academyRewardSource,
  isUnpaidAcademyReward,
  isUnsettledAcademyReward,
} from './academyRewardCatalog.mjs';

export const ACADEMY_REWARD_ACTION_KEYS = Object.freeze([
  ...ACADEMY_PHASES.map((phase) => phase.rewardActionKey),
  CAPSTONE_EXAM.rewardActionKey,
  ACADEMY_BONUS_REWARDS.courseComplete.actionKey,
  ACADEMY_BONUS_REWARDS.perfectExam.actionKey,
  ACADEMY_BONUS_REWARDS.feltLabChampion.actionKey,
  COURSE2_REWARDS.unitQuiz.actionKey,
  COURSE2_REWARDS.finalExam.actionKey,
  FIRST_WEEK_REWARD_KEY.actionKey,
]);

const LEDGER_LIMIT = 1000;
const DR7_DAILY_CAP = 'DR7:user_over_daily_cap';

/**
 * One verdict shape for every Academy award call: { awarded, reason }.
 * A ledger refusal at the daily wallet cap (P0407 DR7) is a cap, not an
 * outage, so the receipt says 'daily_cap' and the reward stays collectible.
 */
export function academyAwardVerdict(awardRes) {
  if (awardRes?.ok && awardRes.data) {
    return { awarded: Math.max(0, Number(awardRes.data.awarded) || 0), reason: String(awardRes.data.reason || 'ok') };
  }
  if (awardRes?.migrationMissing) return { awarded: 0, reason: 'catalog_pending' };
  const error = awardRes?.error;
  if (String(error?.code || '') === 'P0407' && String(error?.message || '').startsWith(DR7_DAILY_CAP)) {
    return { awarded: 0, reason: 'daily_cap' };
  }
  return { awarded: 0, reason: 'unavailable' };
}

/** True when the verdict says the ledger already holds this reference. */
export function verdictPaidElsewhere(verdict) {
  return verdict?.awarded === 0 && ACADEMY_PAID_ELSEWHERE_REASONS.includes(String(verdict?.reason));
}

async function ledgerRowsForReferences(db, uid, references) {
  if (!references.length) return [];
  const { data, error } = await db.from('diamond_transactions')
    .select('reference_id, amount, transaction_type, created_at').eq('user_id', uid)
    // in-list: bounded by the learner's Academy receipts (under 50 keys).
    .in('reference_id', references);
  if (error) throw error;
  return data || [];
}

function paidByReference(rows) {
  const paid = new Map();
  for (const row of rows) {
    const amount = Math.max(0, Number(row?.amount) || 0);
    if (!row?.reference_id || amount <= 0) continue;
    // The ledger's unique reference makes a second row impossible; if a
    // historical copy exists, it is still one reward, counted once.
    if (!paid.has(row.reference_id)) paid.set(row.reference_id, amount);
  }
  return paid;
}

/**
 * Copies the ledger payment onto a receipt that still records zero. Returns
 * the ledger amount, or 0 when the ledger holds no payment for the reward.
 */
export async function reconcileAcademyMilestoneFromLedger(db, { uid, milestoneKey }) {
  const reference = academyRewardReference(milestoneKey, uid);
  if (!reference) return 0;
  const amount = paidByReference(await ledgerRowsForReferences(db, uid, [reference])).get(reference) || 0;
  if (amount > 0) {
    const { error } = await db.from('academy_milestones')
      .update({ diamonds_awarded: amount, award_reason: 'ledger_reconciled' })
      .eq('user_id', uid).eq('milestone_key', milestoneKey).eq('diamonds_awarded', 0);
    if (error) throw error;
  }
  return amount;
}

/**
 * Pure reconciliation of one learner's receipts against the ledger rows for
 * Academy action keys. Each reward appears once:
 *   paid                  receipt and ledger agree (or the receipt predates references)
 *   paid_receipt_lost     ledger paid, receipt still zero (collector repairs it)
 *   unpaid                earned, nothing in the ledger (collectible)
 *   amount_mismatch       receipt and ledger both paid with different amounts
 *   unverified            the award said 'already paid' but no ledger row was read
 * Ledger rows for Academy action keys with no receipt are listed separately
 * (ledgerWithoutReceipt), counted once per reference.
 */
export function summarizeAcademyRewardLedger({ uid, milestones = [], ledgerRows = [] }) {
  const paid = paidByReference(ledgerRows);
  const seen = new Set();
  const usedReferences = new Set();
  const rewards = [];
  for (const row of milestones) {
    const source = academyRewardSource(row?.milestone_key);
    if (!source || seen.has(source.milestoneKey)) continue;
    const reason = String(row.award_reason ?? 'pending');
    const receipt = Math.max(0, Number(row.diamonds_awarded) || 0);
    if (receipt === 0 && !isUnsettledAcademyReward(row)) continue; // badge-only rows
    seen.add(source.milestoneKey);
    const reference = academyRewardReference(source.milestoneKey, uid);
    usedReferences.add(reference);
    const ledger = paid.get(reference) || 0;
    let status = 'unpaid';
    if (receipt > 0 && ledger > 0) status = receipt === ledger ? 'paid' : 'amount_mismatch';
    else if (receipt > 0) status = 'paid';
    else if (ledger > 0) status = 'paid_receipt_lost';
    else if (!isUnpaidAcademyReward(row)) status = 'unverified';
    rewards.push({ milestoneKey: source.milestoneKey, actionKey: source.actionKey, reference, reason, status,
      receiptDiamonds: receipt, ledgerDiamonds: ledger, paidDiamonds: ledger || receipt,
      owedDiamonds: status === 'unpaid' ? source.diamonds : 0 });
  }
  const ledgerWithoutReceipt = [];
  for (const [reference, amount] of paid) {
    if (usedReferences.has(reference)) continue;
    const row = ledgerRows.find((item) => item.reference_id === reference);
    if (!ACADEMY_REWARD_ACTION_KEYS.includes(row?.transaction_type)) continue;
    ledgerWithoutReceipt.push({ reference, actionKey: row.transaction_type, diamonds: amount });
  }
  const sum = (key) => rewards.reduce((total, item) => total + item[key], 0);
  return {
    rewards,
    ledgerWithoutReceipt,
    earnedCount: rewards.length,
    paidDiamonds: sum('paidDiamonds'),
    owedDiamonds: sum('owedDiamonds'),
    unpaidCount: rewards.filter((item) => item.status === 'unpaid').length,
    receiptRepairsCount: rewards.filter((item) => item.status === 'paid_receipt_lost').length,
    mismatchCount: rewards.filter((item) => item.status === 'amount_mismatch').length,
  };
}

/** One learner's Academy receipts and the ledger rows that pay them. */
export async function loadAcademyRewardLedger(db, uid) {
  const { data: milestones, error } = await db.from('academy_milestones')
    .select('id, milestone_key, badge_slug, diamonds_awarded, award_reason, awarded_at').eq('user_id', uid);
  if (error) throw error;
  const { data: ledgerRows, error: ledgerErr } = await db.from('diamond_transactions')
    .select('reference_id, amount, transaction_type, created_at').eq('user_id', uid)
    // in-list: the twelve Academy catalog action keys.
    .in('transaction_type', [...ACADEMY_REWARD_ACTION_KEYS])
    .order('created_at', { ascending: true }).limit(LEDGER_LIMIT);
  if (ledgerErr) throw ledgerErr;
  const rows = ledgerRows || [];
  return { milestones: milestones || [], ledgerRows: rows, truncated: rows.length >= LEDGER_LIMIT };
}

/**
 * Settles every earned, unpaid Academy reward for one learner, once each:
 * a receipt the ledger already pays is repaired from the ledger; otherwise
 * award_diamonds_v2 is retried under the same reference. A refusal at a cap
 * keeps the reward earned with its reason, for the next collection.
 */
export async function collectUnpaidAcademyRewards(db, { uid, awardFn, canAward }) {
  const { milestones } = await loadAcademyRewardLedger(db, uid);
  const candidates = [];
  const seen = new Set();
  for (const row of milestones) {
    if (!isUnsettledAcademyReward(row) || seen.has(row.milestone_key)) continue;
    seen.add(row.milestone_key);
    candidates.push(row);
  }
  const references = candidates.map((row) => academyRewardReference(row.milestone_key, uid));
  const paid = paidByReference(await ledgerRowsForReferences(db, uid, references));
  const results = [];
  for (const row of candidates) {
    const source = academyRewardSource(row.milestone_key);
    const reference = academyRewardReference(row.milestone_key, uid);
    const base = { milestoneKey: row.milestone_key, badgeSlug: row.badge_slug || null };
    const already = paid.get(reference) || 0;
    if (already > 0) {
      const { error } = await db.from('academy_milestones')
        .update({ diamonds_awarded: already, award_reason: 'ledger_reconciled' })
        .eq('user_id', uid).eq('milestone_key', row.milestone_key).eq('diamonds_awarded', 0);
      if (error) throw error;
      results.push({ ...base, outcome: 'reconciled', diamondsAwarded: 0, recordedDiamonds: already, awardReason: 'already_awarded' });
      continue;
    }
    if (!canAward) {
      results.push({ ...base, outcome: 'pending', diamondsAwarded: 0, awardReason: String(row.award_reason ?? 'pending') });
      continue;
    }
    const verdict = academyAwardVerdict(await awardFn(db, {
      p_user_id: uid,
      p_action_key: source.actionKey,
      p_reference_id: reference,
      p_target_id: source.targetId,
      p_metadata: { source: 'zero_to_hero_academy', collected: true, milestone_key: row.milestone_key },
    }));
    if (verdict.awarded > 0) {
      const { error } = await db.from('academy_milestones')
        .update({ diamonds_awarded: verdict.awarded, award_reason: verdict.reason })
        .eq('user_id', uid).eq('milestone_key', row.milestone_key).eq('diamonds_awarded', 0);
      if (error) throw error;
      results.push({ ...base, outcome: 'collected', diamondsAwarded: verdict.awarded, awardReason: verdict.reason });
    } else if (verdictPaidElsewhere(verdict)) {
      const recorded = await reconcileAcademyMilestoneFromLedger(db, { uid, milestoneKey: row.milestone_key });
      results.push({ ...base, outcome: recorded > 0 ? 'reconciled' : 'pending', diamondsAwarded: 0,
        recordedDiamonds: recorded, awardReason: recorded > 0 ? 'already_awarded' : verdict.reason });
    } else {
      if (verdict.reason !== String(row.award_reason ?? '')) {
        const { error } = await db.from('academy_milestones').update({ award_reason: verdict.reason })
          .eq('user_id', uid).eq('milestone_key', row.milestone_key).eq('diamonds_awarded', 0);
        if (error) throw error;
      }
      results.push({ ...base, outcome: 'pending', diamondsAwarded: 0, awardReason: verdict.reason });
    }
  }
  return {
    results,
    collectedDiamonds: results.reduce((sum, item) => sum + item.diamondsAwarded, 0),
    stillOwed: results.filter((item) => item.outcome === 'pending').length,
  };
}
