/**
 * P5-25 — Opt-In "Game-Start & Mutual-Friend Seated" Push Alerts & Strict RG Suppression
 *
 * Pure helpers for evaluating Responsible Gaming / Self-Exclusion suppression
 * and validating alert payloads.
 */

export const ALLOWED_ALERT_TYPES = new Set(['game_start', 'mutual_friend_seated']);
export const ALLOWED_GAME_TYPES = new Set(['NLH', 'PLO', 'PLO5', 'PLO8', 'MIX', 'LHE', 'STUD', 'O8', 'BIGO']);
export const GLOBAL_EXCLUSION_SCOPES = new Set(['global', 'network', 'all', 'platform']);

/**
 * Evaluate whether a user is suppressed by active Responsible Gaming self-exclusion
 * records globally or at a specific venue.
 */
export function evaluateRgSuppression({
  exclusions = [],
  restrictedMemberships = [],
  venueId = null,
  nowMs = Date.now(),
}) {
  const targetVenue = venueId != null && String(venueId).trim() !== ''
    ? String(venueId).trim()
    : null;

  let globalExcluded = false;
  const excludedVenueIds = new Set();

  for (const row of Array.isArray(exclusions) ? exclusions : []) {
    if (!row) continue;
    // If lifted_at is set and in the past, exclusion is no longer active
    if (row.lifted_at) {
      const liftedMs = Date.parse(String(row.lifted_at));
      if (Number.isFinite(liftedMs) && liftedMs <= nowMs) continue;
    }
    // If expires_at is set and in the past, exclusion expired
    if (row.expires_at) {
      const expiresMs = Date.parse(String(row.expires_at));
      if (Number.isFinite(expiresMs) && expiresMs <= nowMs) continue;
    }

    const scope = String(row.scope || 'venue').trim().toLowerCase();
    const rowVenue = row.venue_id != null && String(row.venue_id).trim() !== ''
      ? String(row.venue_id).trim()
      : null;

    if (GLOBAL_EXCLUSION_SCOPES.has(scope) || rowVenue === null) {
      globalExcluded = true;
    } else {
      excludedVenueIds.add(rowVenue);
    }
  }

  for (const mem of Array.isArray(restrictedMemberships) ? restrictedMemberships : []) {
    if (!mem) continue;
    const status = String(mem.membership_status || '').trim().toLowerCase();
    if (status === 'self_excluded' || status === 'banned' || status === 'suspended') {
      if (mem.venue_id != null && String(mem.venue_id).trim() !== '') {
        excludedVenueIds.add(String(mem.venue_id).trim());
      } else {
        globalExcluded = true;
      }
    }
  }

  const venueExcluded = targetVenue !== null && excludedVenueIds.has(targetVenue);
  const suppressed = globalExcluded || venueExcluded;

  return {
    suppressed,
    globalExcluded,
    venueExcluded,
    excludedVenueIds: [...excludedVenueIds],
    code: suppressed ? 'RG_SUPPRESSED' : 'ELIGIBLE',
    reason: globalExcluded
      ? 'Global Responsible Gaming self-exclusion is active - game alerts are suppressed'
      : venueExcluded
        ? 'Venue Responsible Gaming self-exclusion is active - game alerts at this venue are suppressed'
        : null,
  };
}

/**
 * Filter a user's alerts list to suppress any alert covered by an active RG exclusion.
 */
export function filterAlertsByRgSuppression(alerts = [], rgState) {
  if (!rgState) return Array.isArray(alerts) ? alerts : [];
  if (rgState.globalExcluded) return [];
  const excludedSet = new Set(rgState.excludedVenueIds || []);
  return (Array.isArray(alerts) ? alerts : []).filter((a) => {
    if (!a) return false;
    const v = a.venue_id != null ? String(a.venue_id).trim() : null;
    if (v && excludedSet.has(v)) return false;
    return true;
  });
}

export function sanitizeStakes(raw) {
  return String(raw ?? '')
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, '-')
    .replace(/[^\w/$.,+-]/g, '')
    .trim()
    .slice(0, 32);
}
