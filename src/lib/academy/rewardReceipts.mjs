import { ACADEMY_PAID_ELSEWHERE_REASONS } from './academyRewardCatalog.mjs';
// What the graded-assessment screen tells a learner about Diamonds. The
// server decides every amount; this only words its receipts.

const PAID_ELSEWHERE = new Set(ACADEMY_PAID_ELSEWHERE_REASONS);

export function academyRewardReceipts(payload) {
  const list = Array.isArray(payload?.rewardsAwarded) ? payload.rewardsAwarded
    : payload?.milestoneAwarded ? [payload.milestoneAwarded] : [];
  const seen = new Set();
  return list.filter(reward => reward?.milestoneKey && !seen.has(reward.milestoneKey) && seen.add(reward.milestoneKey));
}

export function academyRewardReceiptText(reward) {
  const bonus = ['course-complete', 'perfect-score'].includes(reward?.badgeSlug);
  const name = `${bonus ? '' : 'Badge Unlocked: '}${String(reward?.badgeName || 'Academy Reward')}`;
  const diamonds = Math.max(0, Number(reward?.diamondsAwarded) || 0);
  if (diamonds > 0) return `${name} · +${diamonds} ${diamonds === 1 ? 'Diamond' : 'Diamonds'} Awarded`;
  if (PAID_ELSEWHERE.has(String(reward?.awardReason || ''))) return `${name} · Diamonds Already Paid`;
  return `${name} · Diamonds Pending · Check Earn Diamonds As You Learn`;
}
