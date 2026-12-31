// "Ran 11 Of 12 Scheduled Games" (2026-12-30).
//
// `completed` does not mean the game was played. fn_home_game_auto_complete runs
// hourly and marks EVERY scheduled, confirmed or running game completed about six
// hours after it should have ended, including one nobody started. So:
//   ran       - completed, and either a player was checked in or a table was started;
//   cancelled - its date passed with the host's cancellation on it;
//   unknown   - completed by the clock with no sign either way. Never in the figure.
// Cancellations always leave a record and played games only do when the host uses
// check-in, so a count that ignored the unknowns judged a host who does not use it
// on cancellations alone ("Ran 0 Of 6", 2026-12-30). A host therefore shows nothing
// (no chip, no "new host" mark, no zero) until RELIABILITY_MINIMUM games are proven
// played and at most one is unknown for every UNKNOWN_SHARE proven.
import { fetchAllHomeGameDirectoryRows } from './geoDirectoryServer.mjs';

export const RELIABILITY_MINIMUM = 5;
export const RELIABILITY_WINDOW_DAYS = 365;
const UNKNOWN_SHARE = 5;
const DAY = 86400000;
const BATCH = 100;

export function reliabilitySummary(ran, cancelled, unknown) {
  if (![ran, cancelled, unknown].every((count) => Number.isInteger(count) && count >= 0)) return null;
  return ran >= RELIABILITY_MINIMUM && unknown * UNKNOWN_SHARE <= ran ? { ran, scheduled: ran + cancelled } : null;
}

export function reliabilityLabel(summary) {
  const valid = Number.isInteger(summary?.ran) && Number.isInteger(summary?.scheduled)
    && summary.ran >= RELIABILITY_MINIMUM && summary.ran <= summary.scheduled;
  return valid ? `Ran ${summary.ran} Of ${summary.scheduled} Scheduled Games` : '';
}

async function every(query) {
  const result = await fetchAllHomeGameDirectoryRows(query);
  if (result.error || !result.complete) throw result.error || new Error('Incomplete Game History');
  return result.rows;
}

/** Map of group id to { ran, scheduled }, only for groups with enough history. Throws when it cannot be read whole. */
export async function readHostReliability(db, groupIds, now = Date.now()) {
  const day = (ago) => new Date(now - ago * DAY).toISOString().slice(0, 10);
  const ids = [...new Set((groupIds || []).filter(Boolean).map(String))];
  const games = [];
  for (let i = 0; i < ids.length; i += BATCH) {
    games.push(...await every((start, end) => db.from('commander_home_games')
      .select('id, group_id, status')
      // in-list: at most 100 group ids per request
      .in('group_id', ids.slice(i, i + BATCH))
      .in('status', ['completed', 'cancelled'])
      .gte('scheduled_date', day(RELIABILITY_WINDOW_DAYS))
      // Two days back is over in every room's own time zone.
      .lte('scheduled_date', day(2))
      .order('id', { ascending: true }).range(start, end)));
  }
  // Skip the proof reads for groups that cannot reach the minimum anyway.
  const total = new Map();
  for (const game of games) total.set(String(game.group_id), (total.get(String(game.group_id)) || 0) + 1);
  const counted = games.filter((game) => total.get(String(game.group_id)) >= RELIABILITY_MINIMUM);
  const completed = counted.filter((game) => game.status === 'completed').map((game) => game.id);
  const played = new Set();
  for (let i = 0; i < completed.length; i += BATCH) {
    // in-list: at most 100 game ids per request
    const batch = completed.slice(i, i + BATCH);
    const [seats, tables] = await Promise.all([
      every((start, end) => db.from('commander_home_rsvps').select('id, game_id').in('game_id', batch)
        .not('checked_in_at', 'is', null).order('id', { ascending: true }).range(start, end)),
      every((start, end) => db.from('commander_home_game_tables').select('id, game_id').in('game_id', batch)
        .not('started_at', 'is', null).order('id', { ascending: true }).range(start, end)),
    ]);
    for (const row of [...seats, ...tables]) played.add(row.game_id);
  }
  const out = new Map();
  for (const id of total.keys()) {
    const mine = counted.filter((game) => String(game.group_id) === id);
    const ran = mine.filter((game) => played.has(game.id)).length;
    const cancelled = mine.filter((game) => game.status === 'cancelled').length;
    const summary = reliabilitySummary(ran, cancelled, mine.length - ran - cancelled);
    if (summary) out.set(id, summary);
  }
  return out;
}

/** Listing rows with `host_reliability` ({ ran, scheduled } or null). A failed read shows nothing and never fails the list. */
export async function withHostReliability(db, groups) {
  let known = new Map();
  try { known = await readHostReliability(db, groups.map((group) => group.id)); }
  catch (error) { console.warn('[home-games] host reliability unavailable:', error?.message || error); }
  return groups.map((group) => ({ ...group, host_reliability: known.get(String(group.id)) || null }));
}
