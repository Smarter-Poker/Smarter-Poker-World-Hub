/**
 * Partner Revenue & Consolation P&L Scorecard aggregator for
 * `/api/admin/micro-task-health` and `/admin/micro-task-health`.
 */
import { diamondsFromUsd } from '../money.mjs';
import { MICRO_TASK_PROVIDERS } from './registry.mjs';

export function buildMicroTaskPnlScorecard({
  ledgerRows = [],
  surveyRows = [],
  referralChipRows = [],
} = {}) {
  const byProviderMap = new Map();
  const ensureBucket = (providerId) => {
    const key = String(providerId || 'unknown').trim().toLowerCase() || 'unknown';
    if (!byProviderMap.has(key)) {
      byProviderMap.set(key, {
        provider: key,
        grossPartnerUsd: 0,
        reversedPartnerUsd: 0,
        netPartnerUsd: 0,
        completionDiamondsPaid: 0,
        consolationDiamondsPaid: 0,
        reversedDiamonds: 0,
        unrecoveredDiamonds: 0,
        creditedCount: 0,
        screenoutCount: 0,
        reversalCount: 0,
      });
    }
    return byProviderMap.get(key);
  };

  for (const provider of MICRO_TASK_PROVIDERS) {
    ensureBucket(provider.id);
  }

  for (const row of Array.isArray(ledgerRows) ? ledgerRows : []) {
    if (!row || typeof row !== 'object') continue;
    const bucket = ensureBucket(row.provider);
    const status = String(row.status || '').trim().toLowerCase();
    const usd = Number(row.payout_usd || 0) || 0;
    const diamonds = Number(row.diamonds || 0) || 0;
    const unrecovered = Math.max(0, Math.floor(Number(row.unrecovered_diamonds || 0) || 0));

    if (status === 'credited') {
      bucket.creditedCount += 1;
      bucket.grossPartnerUsd += Math.max(0, usd);
      bucket.completionDiamondsPaid += Math.max(0, Math.floor(diamonds));
    } else if (status === 'screened_out') {
      bucket.screenoutCount += 1;
      const partnerUsd = Math.max(0, usd);
      bucket.grossPartnerUsd += partnerUsd;
      const partnerPaidDiamonds = diamondsFromUsd(partnerUsd, 1);
      const totalAwarded = Math.max(0, Math.floor(diamonds));
      const outOfPocket = Math.max(0, totalAwarded - partnerPaidDiamonds);
      bucket.consolationDiamondsPaid += outOfPocket;
      bucket.completionDiamondsPaid += Math.min(totalAwarded, partnerPaidDiamonds);
    } else if (status === 'reversed' && row.kind === 'credit') {
      // The payment that was taken back. Its reversal is a row of its own, below.
      bucket.grossPartnerUsd += Math.max(0, usd);
    } else if (status === 'reversed') {
      bucket.reversalCount += 1;
      bucket.reversedPartnerUsd += Math.abs(usd);
      bucket.reversedDiamonds += Math.abs(Math.floor(diamonds));
      bucket.unrecoveredDiamonds += unrecovered;
    }
  }

  const byProvider = [];
  const totals = {
    grossPartnerUsd: 0,
    reversedPartnerUsd: 0,
    netPartnerUsd: 0,
    completionDiamondsPaid: 0,
    consolationDiamondsPaid: 0,
    reversedDiamonds: 0,
    unrecoveredDiamonds: 0,
    creditedCount: 0,
    screenoutCount: 0,
    reversalCount: 0,
  };

  for (const item of byProviderMap.values()) {
    const netUsd = item.grossPartnerUsd - item.reversedPartnerUsd;
    const formatted = {
      ...item,
      grossPartnerUsd: Math.round(item.grossPartnerUsd * 100) / 100,
      reversedPartnerUsd: Math.round(item.reversedPartnerUsd * 100) / 100,
      netPartnerUsd: Math.round(netUsd * 100) / 100,
    };
    byProvider.push(formatted);
    totals.grossPartnerUsd += item.grossPartnerUsd;
    totals.reversedPartnerUsd += item.reversedPartnerUsd;
    totals.netPartnerUsd += netUsd;
    totals.completionDiamondsPaid += item.completionDiamondsPaid;
    totals.consolationDiamondsPaid += item.consolationDiamondsPaid;
    totals.reversedDiamonds += item.reversedDiamonds;
    totals.unrecoveredDiamonds += item.unrecoveredDiamonds;
    totals.creditedCount += item.creditedCount;
    totals.screenoutCount += item.screenoutCount;
    totals.reversalCount += item.reversalCount;
  }

  totals.grossPartnerUsd = Math.round(totals.grossPartnerUsd * 100) / 100;
  totals.reversedPartnerUsd = Math.round(totals.reversedPartnerUsd * 100) / 100;
  totals.netPartnerUsd = Math.round(totals.netPartnerUsd * 100) / 100;

  const surveys = Array.isArray(surveyRows) ? surveyRows : [];
  const completedSurveys = surveys.filter((row) => Boolean(row?.completed_at)).length;
  const rewardedSurveys = surveys.filter(
    (row) => Boolean(row?.rewarded_at) || String(row?.status || '') === 'rewarded',
  ).length;
  const referrals = Array.isArray(referralChipRows) ? referralChipRows : [];
  const referralChipsPaid = referrals.reduce(
    (sum, row) => sum + Math.max(0, Number(row?.chips || 0) || 0),
    0,
  );

  return {
    totals,
    byProvider,
    survey: {
      completedCount: completedSurveys,
      rewardedCount: rewardedSurveys,
      diamondsPaid: rewardedSurveys * 1000,
      referralAwardsCount: referrals.length,
      referralChipsPaid: Math.round(referralChipsPaid * 100) / 100,
    },
  };
}
