/**
 * Unified Online-To-Live Club Arena <-> Club Commander Loyalty & Comp Tier Flywheel (P3-24).
 *
 * Normalizes `/api/commander/loyalty/arena-flywheel` payloads across the 5 canonical
 * VIP Tiers (`Bronze`, `Silver`, `Gold`, `Platinum`, `Diamond`) and enforces the
 * statutory real-money cage ring-fence disclosure.
 */

export const FLYWHEEL_VIP_TIERS = Object.freeze([
  Object.freeze({
    key: 'bronze',
    label: 'Bronze',
    minScore: 0,
    perks: ['Unified Club Arena & Live Room Profile Badge', 'Live Waitlist Mobile Check-In Priority'],
  }),
  Object.freeze({
    key: 'silver',
    label: 'Silver',
    minScore: 250,
    perks: ['1.10x Live Freeroll Qualification Multiplier', 'Priority Table Transfer Queue Alerts'],
  }),
  Object.freeze({
    key: 'gold',
    label: 'Gold',
    minScore: 750,
    perks: ['1.25x Live Freeroll Qualification Multiplier', 'Early Tournament Series Seat Reservation'],
  }),
  Object.freeze({
    key: 'platinum',
    label: 'Platinum',
    minScore: 2000,
    perks: ['1.50x Live Freeroll Qualification Multiplier', 'VIP Feature-Table Stream Invitation Priority'],
  }),
  Object.freeze({
    key: 'diamond',
    label: 'Diamond',
    minScore: 5000,
    perks: ['2.00x Live Freeroll Qualification Multiplier', 'Championship Main Event Concierge Registration'],
  }),
]);

export const STATUTORY_RING_FENCE_BADGE =
  'VIP Tier Progression Only: Real-Money Cage Funds Remain Strictly Ring-Fenced Per Venue';

function sanitizeAscii(value) {
  return String(value ?? '')
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, '-')
    .trim();
}

export function resolveFlywheelTierByScore(score) {
  const safeScore = Math.max(0, Number(score) || 0);
  let matchedIdx = 0;
  for (let i = 0; i < FLYWHEEL_VIP_TIERS.length; i += 1) {
    if (safeScore >= FLYWHEEL_VIP_TIERS[i].minScore) {
      matchedIdx = i;
    }
  }
  const current = FLYWHEEL_VIP_TIERS[matchedIdx];
  const next = FLYWHEEL_VIP_TIERS[matchedIdx + 1] || null;
  let progressPct = 100;
  if (next) {
    const span = Math.max(1, next.minScore - current.minScore);
    progressPct = Math.max(0, Math.min(100, Math.round(((safeScore - current.minScore) / span) * 100)));
  }
  return {
    tierIndex: matchedIdx,
    currentTier: current.label,
    nextTier: next ? next.label : null,
    pointsToNextTier: next ? Math.max(0, Math.ceil(next.minScore - safeScore)) : 0,
    progressPct,
  };
}

export function normalizeArenaLoyaltyFlywheel(rawPayload, fallbackLiveHours = 0) {
  const root =
    rawPayload && typeof rawPayload === 'object' && !Array.isArray(rawPayload)
      ? rawPayload.data && typeof rawPayload.data === 'object' && !Array.isArray(rawPayload.data)
        ? rawPayload.data
        : rawPayload
      : {};

  const onlinePointsRaw = Number(
    root.arena_volume_points
    ?? root.online_volume_points
    ?? root.club_arena_points
    ?? root.online_points
    ?? 0
  );
  const onlineVolumePoints = Number.isFinite(onlinePointsRaw) && onlinePointsRaw >= 0
    ? Math.round(onlinePointsRaw)
    : 0;

  const liveHoursRaw = Number(
    root.live_table_hours
    ?? root.commander_table_hours
    ?? root.live_hours
    ?? fallbackLiveHours
    ?? 0
  );
  const liveTableHours = Number.isFinite(liveHoursRaw) && liveHoursRaw >= 0
    ? Math.round(liveHoursRaw * 10) / 10
    : 0;

  // Default combined score formula when upstream omits combined_tier_score:
  // 1 online volume point + 15 tier points per verified live table hour.
  const combinedRaw = Number(
    root.combined_tier_score
    ?? root.tier_points
    ?? root.total_tier_points
    ?? (onlineVolumePoints + Math.round(liveTableHours * 15))
  );
  const combinedScore = Number.isFinite(combinedRaw) && combinedRaw >= 0
    ? Math.round(combinedRaw)
    : 0;

  const derived = resolveFlywheelTierByScore(combinedScore);

  const explicitTierName = sanitizeAscii(root.current_tier || root.vip_tier || root.tier || '');
  const matchedExplicitIdx = explicitTierName
    ? FLYWHEEL_VIP_TIERS.findIndex((t) => t.key === explicitTierName.toLowerCase())
    : -1;

  const tierIndex = matchedExplicitIdx >= 0 ? matchedExplicitIdx : derived.tierIndex;
  const currentTier = FLYWHEEL_VIP_TIERS[tierIndex].label;
  const nextTierObj = FLYWHEEL_VIP_TIERS[tierIndex + 1] || null;

  const explicitPct = Number(root.tier_progress_pct ?? root.progress_pct);
  const progressPct = Number.isFinite(explicitPct)
    ? Math.max(0, Math.min(100, Math.round(explicitPct)))
    : derived.progressPct;

  const rawPerks = Array.isArray(root.unlocked_perks)
    ? root.unlocked_perks
    : Array.isArray(root.perks)
      ? root.perks
      : null;

  const unlockedPerks = rawPerks && rawPerks.length > 0
    ? rawPerks
        .map((p) => (typeof p === 'string' ? sanitizeAscii(p) : sanitizeAscii(p?.title || p?.label || p?.name)))
        .filter(Boolean)
        .slice(0, 6)
    : FLYWHEEL_VIP_TIERS.slice(0, tierIndex + 1)
        .flatMap((t) => t.perks)
        .slice(-4);

  return {
    online_volume_points: onlineVolumePoints,
    live_table_hours: liveTableHours,
    combined_tier_score: combinedScore,
    current_tier: currentTier,
    tier_index: tierIndex,
    next_tier: nextTierObj ? nextTierObj.label : null,
    points_to_next_tier: nextTierObj
      ? Math.max(0, Math.ceil(Number(root.points_to_next_tier ?? (nextTierObj.minScore - combinedScore))))
      : 0,
    progress_pct: nextTierObj ? progressPct : 100,
    unlocked_perks: unlockedPerks,
    ring_fence_notice: STATUTORY_RING_FENCE_BADGE,
  };
}
