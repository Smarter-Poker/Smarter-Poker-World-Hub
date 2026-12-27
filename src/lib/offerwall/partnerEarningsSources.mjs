/**
 * Publisher earnings sources for weekly payout matching.
 * None of the registered partners expose a publisher earnings report API
 * on the credentials this app already holds. Each partner is therefore
 * marked manual_source_needed unless the owner entered that week's report.
 * Monthly statements stay on the monthly reconciliation path.
 */
import { MICRO_TASK_PROVIDERS } from './engine/registry.mjs';

export const MANUAL_SOURCE_NEEDED = 'manual_source_needed';

export function partnerEarningsSource(providerId) {
  const id = String(providerId || '').trim().toLowerCase();
  const known = MICRO_TASK_PROVIDERS.find((item) => item.id === id);
  return {
    provider: id,
    name: known?.name || id,
    kind: MANUAL_SOURCE_NEEDED,
    api: null,
    reason: 'no_publisher_earnings_api',
  };
}

export function allPartnerEarningsSources(providers = MICRO_TASK_PROVIDERS) {
  return (Array.isArray(providers) ? providers : MICRO_TASK_PROVIDERS).map((item) => (
    partnerEarningsSource(item.id)
  ));
}

export async function fetchPartnerWeeklyEarnings(_providerId, _weekStart, _env = process.env) {
  return {
    ok: false,
    source: MANUAL_SOURCE_NEEDED,
    reportedRevenueUsd: null,
    reportedDiamonds: null,
    reportedReversalsUsd: null,
  };
}
