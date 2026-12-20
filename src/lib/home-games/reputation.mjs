// Post-game thumbs up or down and the reputation hosts see on a join request
// (2026-12-18). The database owns who may rate whom and when (hg_rate: the
// host and the players of a completed game, for seven days, once each, and
// never oneself). This module only shapes the calls and the summary.
// Pinned by __tests__/home-game-reputation.test.mjs.

export const RATING_WINDOW_DAYS = 7;

// A completed game is open for ratings for seven days after its date.
export function ratingOpen(game, now = Date.now()) {
  if (game?.status !== 'completed') return false;
  const day = Date.parse(String(game.scheduled_date || '') + 'T23:59:59Z');
  return Number.isFinite(day) && now <= day + RATING_WINDOW_DAYS * 86400e3;
}

export async function rate(db, { game, user, up }) {
  if (typeof up !== 'boolean') throw new Error('Choose Thumbs Up Or Thumbs Down');
  const { data, error } = await db.rpc('hg_rate', { p_game: game, p_user: user, p_up: up });
  if (error) throw error;
  return data;
}

// Accepts the database summary in either shape (up/down or thumbs_up/thumbs_down)
// and returns plain counts; anything unreadable is null, never zero.
export function reputationSummary(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const n = (v) => (Number.isInteger(v) && v >= 0 ? v : null);
  const up = n(raw.up ?? raw.thumbs_up);
  const down = n(raw.down ?? raw.thumbs_down);
  const noShows = n(raw.no_shows ?? raw.noShows);
  const games = n(raw.games ?? raw.games_played);
  if (up === null && down === null && noShows === null && games === null) return null;
  return { up, down, noShows, games };
}

export function reputationLine(summary) {
  if (!summary) return 'No Game History Yet';
  const parts = [];
  if (summary.games !== null) parts.push(`${summary.games} ${summary.games === 1 ? 'Game' : 'Games'}`);
  if (summary.up !== null) parts.push(`${summary.up} Thumbs Up`);
  if (summary.down !== null) parts.push(`${summary.down} Thumbs Down`);
  if (summary.noShows !== null) parts.push(`${summary.noShows} ${summary.noShows === 1 ? 'No-Show' : 'No-Shows'}`);
  return parts.length ? parts.join(' · ') : 'No Game History Yet';
}

export async function readReputation(db, user) {
  const { data, error } = await db.rpc('hg_reputation', { p_user: user });
  if (error) throw error;
  return reputationSummary(data);
}

// The accounts a host may rate for one game, from
// rpc_hg_list_tables_and_reservations: seated or reserved accounts, once
// each, never guests and never the host.
export function attendeesToRate(listing, hostId) {
  const seen = new Map();
  for (const table of listing?.tables || []) {
    for (const r of table?.reservations || []) {
      const id = r?.user_id;
      if (!id || id === hostId || r.is_guest || ['released', 'cancelled', 'no_show', 'no_show_released'].includes(r.status)) continue;
      if (!seen.has(id)) seen.set(id, { userId: id, name: r.display_name || r.player_name || r.name || 'Player' });
    }
  }
  return [...seen.values()];
}
