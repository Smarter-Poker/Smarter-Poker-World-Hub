/**
 * Shared normalizers for Empirical Waitlist Seat-Turnover ETA (#6) and
 * Dynamic Happy-Hour / Comp Multiplier Yield Windows (#17).
 *
 * Pure helpers with zero em-dashes or en-dashes (Rule 0).
 */
import { formatWaitlistEtaLabel } from '@smarter-poker/commander-shared/lib/commander/playerApiContracts';

function stripEmDashes(value) {
  return String(value || '').replace(/[\u2012\u2013\u2014\u2015]/g, '-').trim();
}

function normalizeGameMatchToken(gameType, stakes) {
  const g = String(gameType || '').trim().toUpperCase();
  const s = String(stakes || '').replace(/[$\s]/g, '').trim().toUpperCase();
  return `${g}|${s}`;
}

/**
 * Resolve an empirical waitlist ETA display label (e.g. "~12-18 min") for a
 * given game column from `/api/commander/waitlist/eta?venue_id=...`.
 * Supports both nested `{ game_type, stakes, eta: { min_minutes, max_minutes, label } }`
 * payloads and flat `{ game_type, stakes, min_minutes, max_minutes }` fixtures.
 */
export function resolveWaitlistGameEtaLabel(etaPayload, gameType, stakes, queueCount = 0) {
  if (!etaPayload || typeof etaPayload !== 'object') return null;
  const root = etaPayload.data && typeof etaPayload.data === 'object' ? etaPayload.data : etaPayload;
  const targetKey = normalizeGameMatchToken(gameType, stakes);
  const cleanGame = String(gameType || '').trim().toUpperCase();
  const cleanStakes = String(stakes || '').trim().toUpperCase();

  let matched = null;

  const listCandidates = [root.games, root.etas, root.estimates, root.columns];
  for (const list of listCandidates) {
    if (!Array.isArray(list)) continue;
    matched = list.find((item) => {
      if (!item || typeof item !== 'object') return false;
      const itemKey = normalizeGameMatchToken(item.game_type || item.gameType, item.stakes);
      if (itemKey === targetKey) return true;
      const rawKey = String(item.key || item.game_key || '').trim().toUpperCase();
      return (
        rawKey === targetKey
        || rawKey === `${cleanGame}:${cleanStakes}`
        || rawKey === `${cleanStakes} ${cleanGame}`
        || rawKey === `${cleanGame} ${cleanStakes}`
      );
    }) || null;
    if (matched) break;
  }

  if (!matched) {
    const mapCandidates = [root.by_game, root.game_etas, root.byGame];
    for (const mapObj of mapCandidates) {
      if (!mapObj || typeof mapObj !== 'object' || Array.isArray(mapObj)) continue;
      for (const [k, val] of Object.entries(mapObj)) {
        const upperK = String(k || '').trim().toUpperCase();
        if (
          upperK === targetKey
          || upperK === `${cleanGame}:${cleanStakes}`
          || upperK === `${cleanStakes} ${cleanGame}`
          || upperK === `${cleanGame} ${cleanStakes}`
        ) {
          matched = typeof val === 'string' ? { eta_label: val } : val;
          break;
        }
      }
      if (matched) break;
    }
  }

  if (!matched) {
    const fallback = root.default_eta || root.venue_eta || (
      (root.min_minutes != null || root.eta_low_minutes != null || root.avg_seat_wait_minutes != null || (root.eta && typeof root.eta === 'object'))
        ? root
        : null
    );
    if (fallback && typeof fallback === 'object') {
      matched = fallback;
    }
  }

  if (!matched || typeof matched !== 'object') return null;

  const etaObj = (matched.eta && typeof matched.eta === 'object' && !Array.isArray(matched.eta))
    ? matched.eta
    : matched;

  const formatted = formatWaitlistEtaLabel(etaObj) || (etaObj !== matched ? formatWaitlistEtaLabel(matched) : null);
  if (formatted) return stripEmDashes(formatted);

  const perSpot = Number(
    etaObj.avg_seat_wait_minutes
    ?? etaObj.per_player_minutes
    ?? etaObj.turnover_minutes
    ?? matched.avg_seat_wait_minutes
    ?? matched.per_player_minutes
    ?? matched.turnover_minutes
  );
  if (Number.isFinite(perSpot) && perSpot > 0) {
    const spots = Math.max(1, Number(queueCount) || 1);
    const low = Math.max(2, Math.round(perSpot * spots * 0.8));
    const high = Math.max(low + 3, Math.round(perSpot * spots * 1.2));
    return formatWaitlistEtaLabel({ min_minutes: low, max_minutes: high });
  }

  for (const labelCandidate of [etaObj.eta_label, etaObj.label, matched.eta_label, matched.label]) {
    if (typeof labelCandidate === 'string' && labelCandidate.trim()) {
      return stripEmDashes(labelCandidate);
    }
  }
  return null;
}

/**
 * Normalize `/api/commander/venues/[id]/active-yield` response into a safe
 * display model (or `null` when no yield promotion window is active).
 * Supports real Commander `{ is_yield_active, effective_pricing, active_promotions }`
 * envelopes as well as flat test fixtures.
 */
export function normalizeActiveVenueYield(rawPayload) {
  if (!rawPayload || typeof rawPayload !== 'object') return null;
  const root = rawPayload.data && typeof rawPayload.data === 'object' ? rawPayload.data : rawPayload;

  if (root.is_yield_active === false) return null;

  const effectivePricing = (root.effective_pricing && typeof root.effective_pricing === 'object' && !Array.isArray(root.effective_pricing))
    ? root.effective_pricing
    : null;
  const topPromotion = (Array.isArray(root.active_promotions) && root.active_promotions.length > 0 && typeof root.active_promotions[0] === 'object')
    ? root.active_promotions[0]
    : null;

  const candidate =
    root.active_yield
    || root.window
    || root.active_window
    || root.yield_window
    || root.promotion
    || topPromotion
    || effectivePricing
    || root;

  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return null;
  if (candidate.active === false || candidate.is_active === false) return null;

  const seatFeeDiscountPct = Math.max(
    0,
    Math.round(
      Number(
        effectivePricing?.seat_fee_discount_pct
        ?? effectivePricing?.discount_pct
        ?? topPromotion?.seat_fee_discount_pct
        ?? topPromotion?.discount_pct
        ?? candidate.seat_fee_discount_pct
        ?? candidate.discount_pct
        ?? candidate.time_rake_discount_pct
        ?? 0
      ) || 0
    )
  );
  const rawMult = Number(
    effectivePricing?.comp_multiplier
    ?? effectivePricing?.comps_multiplier
    ?? topPromotion?.comp_multiplier
    ?? topPromotion?.comps_multiplier
    ?? candidate.comp_multiplier
    ?? candidate.comps_multiplier
    ?? candidate.multiplier
    ?? 1
  );
  const compMultiplier = Number.isFinite(rawMult) && rawMult > 1 ? Number(rawMult.toFixed(2)) : 1;
  const badgeLabel = stripEmDashes(
    effectivePricing?.badge_label
    || topPromotion?.badge_label
    || topPromotion?.title
    || topPromotion?.name
    || candidate.badge_label
    || candidate.label
    || candidate.title
    || candidate.name
    || ''
  );
  const description = stripEmDashes(
    topPromotion?.description
    || topPromotion?.summary
    || effectivePricing?.description
    || candidate.description
    || candidate.summary
    || ''
  );
  const endsAt =
    topPromotion?.ends_at
    || topPromotion?.end_time
    || effectivePricing?.ends_at
    || candidate.ends_at
    || candidate.end_time
    || null;

  const hasActiveWindow =
    root.is_yield_active === true
    || candidate.active === true
    || candidate.is_active === true
    || seatFeeDiscountPct > 0
    || compMultiplier > 1
    || Boolean(badgeLabel);

  if (!hasActiveWindow) return null;

  return {
    active: true,
    badge_label: badgeLabel || (compMultiplier > 1 ? `${compMultiplier}x Comps Active Now` : 'Happy Hour Yield Active'),
    seat_fee_discount_pct: seatFeeDiscountPct,
    comp_multiplier: compMultiplier,
    description,
    ends_at: endsAt,
  };
}
