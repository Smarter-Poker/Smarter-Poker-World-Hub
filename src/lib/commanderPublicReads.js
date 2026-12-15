/**
 * Shapes for the PUBLIC Commander reads the player pages use (2026-10-19).
 *
 * The player pages under /hub/commander used to call the staff listings
 * (/api/commander/promotions, /leaderboards, /leagues, /games/venue/:id),
 * which have been staff-only since the 2026-08-20 Commander audit, so every
 * player got 401 "Staff Authentication Required". They now read the public,
 * display-column routes (promotions/active, leaderboards/active,
 * leagues/active, games/live). Those name a few fields differently from the
 * staff rows the page components were written against; these helpers map
 * them back so the existing cards render unchanged.
 */

export function publicPromotionsUrl(venueId) {
  return `/api/commander/promotions/active?venue_id=${encodeURIComponent(venueId)}`;
}

export function publicLeaderboardsUrl(venueId) {
  return `/api/commander/leaderboards/active?venue_id=${encodeURIComponent(venueId)}`;
}

export function publicVenueGamesUrl(venueId) {
  return `/api/commander/games/live?venue_id=${encodeURIComponent(venueId)}`;
}

export const PUBLIC_LEAGUES_URL = '/api/commander/leagues/active';

export function publicVenueLeaguesUrl(venueId) {
  return `/api/commander/leagues/active?venue_id=${encodeURIComponent(venueId)}`;
}

const TYPE_LABELS = {
  high_hand: 'High Hand',
  bad_beat: 'Bad Beat',
  splash_pot: 'Splash Pot',
  drawing: 'Drawing',
  leaderboard: 'Leaderboard',
};

function titleWords(value) {
  return String(value || '')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

/** A promotions/active row in the shape PromotionCard renders. */
export function normalizePublicPromotion(p) {
  if (!p || typeof p !== 'object') return null;
  const amount = p.prize_amount ?? p.prize_value;
  const days = Array.isArray(p.days_of_week) && p.days_of_week.length ? p.days_of_week.join(', ') : null;
  return {
    ...p,
    is_active: p.is_active ?? true,
    prize_amount: Number.isFinite(Number(amount)) ? Number(amount) : 0,
    frequency: p.frequency || days || (p.is_recurring ? 'Recurring' : (TYPE_LABELS[p.promotion_type] || titleWords(p.promotion_type) || 'Promotion')),
  };
}

/** A games/live row in the shape the check-in game list renders. */
export function normalizePublicGame(g) {
  if (!g || typeof g !== 'object') return null;
  return {
    ...g,
    table_number: g.table_number ?? g.commander_tables?.table_number ?? null,
    player_count: g.player_count ?? g.current_players ?? 0,
  };
}

const ACTIVE_DISCOVERY_LEAGUE_STATUSES = new Set(['active', 'upcoming']);
const SAFE_LEAGUE_ID_RE = /^[0-9a-zA-Z_-]{1,64}$/;

/**
 * Normalize a public league row (from venue-offerings `leagues` or
 * `/api/commander/leagues/active?venue_id=<id>`) into the shape rendered by
 * Poker Near Me and Venue Detail Active Poker Leagues cards.
 */
export function normalizePublicVenueLeague(raw, helpers = null) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const id = String(raw.id ?? raw.league_id ?? '').trim();
  if (!SAFE_LEAGUE_ID_RE.test(id)) return null;
  if (raw.is_practice) return null;

  const status = String(raw.status || 'active').toLowerCase().trim();
  if (!ACTIVE_DISCOVERY_LEAGUE_STATUSES.has(status)) return null;

  const name = String(raw.name ?? raw.league_name ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  if (!name) return null;

  const season = String(raw.season ?? raw.season_label ?? '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();

  const scoringLabel = helpers?.getScoringLabel
    ? helpers.getScoringLabel(raw.scoring_system ?? raw.scoring_formula)
    : (typeof raw.scoring_label === 'string' && raw.scoring_label.trim()
      ? raw.scoring_label.trim()
      : 'Placement Table');

  const prizeSummary = helpers?.formatPrizePoolSummary
    ? helpers.formatPrizePoolSummary(raw, raw.accrued_prize_pool)
    : null;

  let prizeText = prizeSummary?.primaryText || '';
  let prizeDetailText = prizeSummary?.detailText || '';
  if (!prizeText) {
    const accrued = Number(raw.accrued_prize_pool);
    const gtd = Number(raw.prize_pool);
    if (Number.isFinite(accrued) && accrued > 0) {
      prizeText = `$${Math.round(accrued).toLocaleString('en-US')} Accrued`;
      if (Number.isFinite(gtd) && gtd > 0) {
        prizeDetailText = `$${Math.round(gtd).toLocaleString('en-US')} GTD`;
      }
    } else if (Number.isFinite(gtd) && gtd > 0) {
      prizeText = `$${Math.round(gtd).toLocaleString('en-US')} GTD`;
    }
  }

  const playerCount = Math.max(0, Math.trunc(Number(raw.player_count ?? raw.players_count ?? raw.total_players) || 0));
  const eventsCount = Math.max(0, Math.trunc(Number(raw.events_count ?? raw.total_events) || 0));

  return {
    id,
    name,
    season,
    status,
    statusLabel: status === 'upcoming' ? 'Upcoming' : 'Active',
    scoringLabel,
    prizeText,
    prizeDetailText,
    playerCount,
    eventsCount,
    venueId: raw.venue_id != null ? Number(raw.venue_id) : null,
    venues: Array.isArray(raw.venues) ? raw.venues.map(Number).filter(Number.isFinite) : null,
    href: `/hub/commander/leagues/${encodeURIComponent(id)}`,
  };
}
