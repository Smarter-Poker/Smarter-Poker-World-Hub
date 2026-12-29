/**
 * P6-26 — Live Event Trigger Evaluator for `commander_game_start_alerts` (With Strict RG Suppression)
 *
 * Pure deterministic evaluator matching:
 *   1. `game_start`: a live game at `alert.venue_id` matching `game_type` and `stakes`
 *      with `seatedCount >= alert.min_players`.
 *   2. `mutual_friend_seated`: `alert.friend_user_id` currently seated at `alert.venue_id`.
 *
 * Strict Responsible Gaming & Cooldown Invariants:
 *   - Any user present in `excludedUserIds` (global RG self-exclusion) or excluded for
 *     `alert.venue_id` in `excludedVenuesByUser` is strictly suppressed and never triggered.
 *   - Per-alert cooldown defaults to 6 hours (`6 * 3600 * 1000` ms) from `last_triggered_at`.
 */

export const DEFAULT_ALERT_COOLDOWN_MS = 6 * 3600 * 1000;

const INACTIVE_GAME_STATUSES = new Set([
  'closed',
  'completed',
  'cancelled',
  'canceled',
  'ended',
  'archived',
]);

export function normalizeAlertGameType(raw) {
  return String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

export function normalizeAlertStakes(raw) {
  return String(raw ?? '')
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, '-')
    .replace(/\$/g, '')
    .replace(/\s+/g, '')
    .toLowerCase();
}

function toStringSet(collection) {
  const out = new Set();
  if (!collection) return out;
  if (collection instanceof Set) {
    for (const v of collection) {
      if (v != null && String(v).trim() !== '') out.add(String(v).trim());
    }
    return out;
  }
  if (Array.isArray(collection)) {
    for (const v of collection) {
      if (v != null && String(v).trim() !== '') out.add(String(v).trim());
    }
  }
  return out;
}

function getVenueSeatedSet(seatedFriendsByVenue, venueKey) {
  if (!seatedFriendsByVenue || !venueKey) return new Set();
  const raw =
    seatedFriendsByVenue instanceof Map
      ? seatedFriendsByVenue.get(venueKey)
      : seatedFriendsByVenue[venueKey];
  if (!raw) return new Set();
  if (raw instanceof Set) return toStringSet(raw);
  if (Array.isArray(raw)) {
    const out = new Set();
    for (const entry of raw) {
      if (typeof entry === 'string' || typeof entry === 'number') {
        const s = String(entry).trim();
        if (s) out.add(s);
      } else if (entry && typeof entry === 'object') {
        const id = entry.user_id ?? entry.player_id ?? entry.id;
        if (id != null && String(id).trim() !== '') out.add(String(id).trim());
      }
    }
    return out;
  }
  return new Set();
}

function isVenueExcludedForUser(excludedVenuesByUser, userId, venueKey) {
  if (!excludedVenuesByUser || !userId || !venueKey) return false;
  const raw =
    excludedVenuesByUser instanceof Map
      ? excludedVenuesByUser.get(userId)
      : excludedVenuesByUser[userId];
  if (!raw) return false;
  return toStringSet(raw).has(venueKey);
}

function isLiveGameEligible(game) {
  if (!game || typeof game !== 'object') return false;
  const status = String(game.status || 'running').trim().toLowerCase();
  return !INACTIVE_GAME_STATUSES.has(status);
}

function resolveSeatedCount(game) {
  const raw = game?.current_players ?? game?.seated_count ?? game?.player_count ?? 0;
  const n = Number(raw);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

/**
 * Pure deterministic evaluator for `commander_game_start_alerts`.
 */
export function evaluateGameStartAlerts({
  alerts = [],
  liveGames = [],
  seatedFriendsByVenue = {},
  excludedUserIds = new Set(),
  excludedVenuesByUser = null,
  nowMs = Date.now(),
  cooldownMs = DEFAULT_ALERT_COOLDOWN_MS,
} = {}) {
  const globalExcluded = toStringSet(excludedUserIds);
  const safeNowMs = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
  const safeCooldownMs = Number.isFinite(Number(cooldownMs)) && Number(cooldownMs) >= 0
    ? Number(cooldownMs)
    : DEFAULT_ALERT_COOLDOWN_MS;

  // Index eligible live games by venue_id string for O(1) lookup per alert.
  const gamesByVenue = new Map();
  for (const game of Array.isArray(liveGames) ? liveGames : []) {
    if (!isLiveGameEligible(game)) continue;
    const venueKey = game.venue_id != null ? String(game.venue_id).trim() : '';
    if (!venueKey) continue;
    let bucket = gamesByVenue.get(venueKey);
    if (!bucket) {
      bucket = [];
      gamesByVenue.set(venueKey, bucket);
    }
    bucket.push(game);
  }

  const triggered = [];
  let evaluated = 0;
  let suppressedRgCount = 0;
  let skippedCooldownCount = 0;
  let skippedInactiveCount = 0;

  for (const alert of Array.isArray(alerts) ? alerts : []) {
    if (!alert || typeof alert !== 'object' || !alert.id) continue;
    evaluated += 1;

    if (alert.is_active === false) {
      skippedInactiveCount += 1;
      continue;
    }

    const userId = alert.user_id != null ? String(alert.user_id).trim() : '';
    const venueKey = alert.venue_id != null ? String(alert.venue_id).trim() : '';
    if (!userId || !venueKey) continue;

    // Strict Responsible Gaming suppression check (global or venue-scoped).
    if (globalExcluded.has(userId) || isVenueExcludedForUser(excludedVenuesByUser, userId, venueKey)) {
      suppressedRgCount += 1;
      continue;
    }

    // Per-alert 6-hour cooldown enforcement.
    if (alert.last_triggered_at) {
      const lastMs = Date.parse(String(alert.last_triggered_at));
      if (Number.isFinite(lastMs) && safeNowMs - lastMs < safeCooldownMs) {
        skippedCooldownCount += 1;
        continue;
      }
    }

    const kind = String(alert.alert_kind || alert.alert_type || '').trim().toLowerCase();

    if (kind === 'game_start') {
      const venueGames = gamesByVenue.get(venueKey) || [];
      const wantedGameType = normalizeAlertGameType(alert.game_type);
      const wantedStakes = normalizeAlertStakes(alert.stakes);
      const minPlayers = Math.max(1, Number(alert.min_players) || 1);

      const matchedGame = venueGames.find((g) => {
        if (wantedGameType && normalizeAlertGameType(g.game_type) !== wantedGameType) {
          return false;
        }
        if (wantedStakes && normalizeAlertStakes(g.stakes) !== wantedStakes) {
          return false;
        }
        return resolveSeatedCount(g) >= minPlayers;
      });

      if (matchedGame) {
        const seatedCount = resolveSeatedCount(matchedGame);
        const gameLabel = [matchedGame.stakes || alert.stakes, matchedGame.game_type || alert.game_type]
          .filter(Boolean)
          .join(' ')
          .trim() || 'Live Cash Game';
        triggered.push({
          alert_id: String(alert.id),
          user_id: userId,
          venue_id: venueKey,
          alert_kind: 'game_start',
          game_id: matchedGame.id != null ? String(matchedGame.id) : null,
          game_type: matchedGame.game_type || alert.game_type || null,
          stakes: matchedGame.stakes || alert.stakes || null,
          seated_count: seatedCount,
          friend_user_id: null,
          title: `${gameLabel} Now Running`,
          message: `${gameLabel} Has ${seatedCount} Players Seated And Ready For Action.`,
        });
      }
    } else if (kind === 'mutual_friend_seated') {
      const friendId = alert.friend_user_id != null ? String(alert.friend_user_id).trim() : '';
      if (!friendId) continue;
      const seatedAtVenue = getVenueSeatedSet(seatedFriendsByVenue, venueKey);
      if (seatedAtVenue.has(friendId)) {
        triggered.push({
          alert_id: String(alert.id),
          user_id: userId,
          venue_id: venueKey,
          alert_kind: 'mutual_friend_seated',
          game_id: null,
          game_type: alert.game_type || null,
          stakes: alert.stakes || null,
          seated_count: null,
          friend_user_id: friendId,
          title: 'Mutual Friend Seated',
          message: 'Your Mutual Friend Just Sat Down At A Live Table.',
        });
      }
    }
  }

  return {
    triggered,
    stats: {
      evaluated,
      triggeredCount: triggered.length,
      suppressedRgCount,
      skippedCooldownCount,
      skippedInactiveCount,
    },
  };
}
