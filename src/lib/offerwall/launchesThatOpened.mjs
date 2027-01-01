/**
 * Did the tasks our server opened really open? A page records a start right after
 * a launch it can use, so a click with no start is a player looking at a refusal.
 * From 2026-12-26 to 12-31 every Offerwall.GG launch from Club Arena ended there
 * and nothing counted it.
 */
import { rawOfferId } from './listedTerms.mjs';

export const LAUNCH_WINDOW_MS = 24 * 60 * 60 * 1000;
export const START_FOLLOWS_MS = 60_000;
/** One player closing a tab is not a broken launch: two players, and half of all launches. */
export const MIN_BLOCKED_PLAYERS = 2;
export const BLOCKED_SHARE = 0.5;

export function launchesThatOpened({ activityRows = [], now = Date.now() } = {}) {
  const rows = (Array.isArray(activityRows) ? activityRows : []).map((row) => ({
    event: row?.event,
    provider: String(row?.provider || '').toLowerCase(),
    at: Date.parse(row?.created_at || ''),
    key: `${row?.user_id}|${row?.provider}|${rawOfferId(row?.provider, row?.offer_id)}`,
    player: row?.user_id,
  }));
  const starts = new Map();
  for (const row of rows) if (row.event === 'start') starts.set(row.key, [...(starts.get(row.key) || []), row.at]);
  const byProvider = new Map();
  for (const row of rows) {
    // A launch of this minute may still be on its way to its start.
    if (row.event !== 'click' || !(row.at > now - LAUNCH_WINDOW_MS) || row.at > now - START_FOLLOWS_MS) continue;
    const found = byProvider.get(row.provider) || { provider: row.provider, launches: 0, unopened: 0, players: new Set() };
    found.launches += 1;
    if (!(starts.get(row.key) || []).some((at) => at >= row.at - 5000 && at <= row.at + START_FOLLOWS_MS)) {
      found.unopened += 1;
      found.players.add(row.player);
    }
    byProvider.set(row.provider, found);
  }
  return [...byProvider.values()].map(({ players, ...row }) => ({
    ...row,
    blockedPlayers: players.size,
    ok: players.size < MIN_BLOCKED_PLAYERS || row.unopened / row.launches < BLOCKED_SHARE,
  }));
}
