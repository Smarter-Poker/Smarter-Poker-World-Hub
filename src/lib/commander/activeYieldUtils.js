/**
 * Shared normalizers for Empirical Waitlist Seat-Turnover ETA (#6) and
 * Dynamic Happy-Hour / Comp Multiplier Yield Windows (#17).
 *
 * Pure helpers with zero em-dashes (Rule 0).
 */
import { formatWaitlistEtaLabel } from '@smarter-poker/commander-shared/lib/commander/playerApiContracts';

function stripEmDashes(value) {
  return String(value || '').replace(/\u2014/g, '-').trim();
}

function normalizeGameMatchToken(gameType, stakes) {
  const g = String(gameType || '').trim().toUpperCase();
  const s = String(stakes || '').replace(/[$\s]/g, '').trim().toUpperCase();
  return `${g}|${s}`;
}

/**
 * Resolve an empirical waitlist ETA display label (e.g. "~12-18 min") for a
 * given game column from `/api/commander/waitlist/eta?venue_id=...`.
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
      (root.min_minutes != null || root.eta_low_minutes != null || root.avg_seat_wait_minutes != null)
        ? root
        : null
    );
    if (fallback && typeof fallback === 'object') {
      matched = fallback;
    }
  }

  if (!matched || typeof matched !== 'object') return null;

  const formatted = formatWaitlistEtaLabel(matched);
  if (formatted) return stripEmDashes(formatted);

  const perSpot = Number(matched.avg_seat_wait_minutes ?? matched.per_player_minutes ?? matched.turnover_minutes);
  if (Number.isFinite(perSpot) && perSpot > 0) {
    const spots = Math.max(1, Number(queueCount) || 1);
    const low = Math.max(2, Math.round(perSpot * spots * 0.8));
    const high = Math.max(low + 3, Math.round(perSpot * spots * 1.2));
    return formatWaitlistEtaLabel({ min_minutes: low, max_minutes: high });
  }

  if (typeof matched.eta_label === 'string' && matched.eta_label.trim()) {
    return stripEmDashes(matched.eta_label);
  }
  if (typeof matched.label === 'string' && matched.label.trim()) {
    return stripEmDashes(matched.label);
  }
  return null;
}

/**
 * Normalize `/api/commander/venues/[id]/active-yield` response into a safe
 * display model (or `null` when no yield promotion window is active).
 */
export function normalizeActiveVenueYield(rawPayload) {
  if (!rawPayload || typeof rawPayload !== 'object') return null;
  const root = rawPayload.data && typeof rawPayload.data === 'object' ? rawPayload.data : rawPayload;
  const candidate =
    root.active_yield
    || root.window
    || root.active_window
    || root.yield_window
    || root.promotion
    || root;

  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return null;
  if (candidate.active === false || candidate.is_active === false) return null;

  const seatFeeDiscountPct = Math.max(
    0,
    Math.round(Number(candidate.seat_fee_discount_pct ?? candidate.discount_pct ?? candidate.time_rake_discount_pct ?? 0) || 0)
  );
  const rawMult = Number(candidate.comp_multiplier ?? candidate.comps_multiplier ?? candidate.multiplier ?? 1);
  const compMultiplier = Number.isFinite(rawMult) && rawMult > 1 ? Number(rawMult.toFixed(2)) : 1;
  const badgeLabel = stripEmDashes(candidate.badge_label || candidate.label || candidate.title || candidate.name || '');
  const description = stripEmDashes(candidate.description || candidate.summary || '');
  const endsAt = candidate.ends_at || candidate.end_time || null;

  const hasActiveWindow =
    candidate.active === true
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
