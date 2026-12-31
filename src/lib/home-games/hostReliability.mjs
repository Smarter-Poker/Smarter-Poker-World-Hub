// "Ran 11 Of 12 Scheduled Games" and "Games Hosted" (2026-12-30).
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
const RECENT_DAYS = 90;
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

/**
 * Map of group id to what the record proves: `hosted` (every game ever proven played),
 * `recent` (the same, last 90 days) and `reliability` ({ ran, scheduled } or null).
 * commander_home_groups.games_hosted is a counter fn_home_game_auto_complete adds to
 * for games the clock closed (it read 25 on a listing with no proven game, 2026-12-30),
 * so no screen or answer may use it: this is the only "Games Hosted" figure.
 * Throws when it cannot be read whole.
 */
export async function readHostHistory(db, groupIds, now = Date.now()) {
  const day = (ago) => new Date(now - ago * DAY).toISOString().slice(0, 10);
  const ids = [...new Set((groupIds || []).filter(Boolean).map(String))];
  const games = [];
  for (let i = 0; i < ids.length; i += BATCH) {
    games.push(...await every((start, end) => db.from('commander_home_games')
      .select('id, group_id, status, scheduled_date')
      // in-list: at most 100 group ids per request
      .in('group_id', ids.slice(i, i + BATCH))
      .in('status', ['completed', 'cancelled'])
      .order('id', { ascending: true }).range(start, end)));
  }
  const completed = games.filter((game) => game.status === 'completed').map((game) => game.id);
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
  const out = new Map(ids.map((id) => [id, { hosted: 0, recent: 0, ran: 0, cancelled: 0, unknown: 0 }]));
  for (const game of games) {
    const mine = out.get(String(game.group_id));
    const proven = game.status === 'completed' && played.has(game.id);
    if (proven) mine.hosted += 1;
    if (proven && game.scheduled_date >= day(RECENT_DAYS)) mine.recent += 1;
    // Reliability judges the past year only; two days back is over in every room's own time zone.
    if (game.scheduled_date < day(RELIABILITY_WINDOW_DAYS) || game.scheduled_date > day(2)) continue;
    mine[proven ? 'ran' : game.status === 'cancelled' ? 'cancelled' : 'unknown'] += 1;
  }
  return new Map([...out].map(([id, { hosted, recent, ran, cancelled, unknown }]) => [id,
    { hosted, recent, reliability: reliabilitySummary(ran, cancelled, unknown) }]));
}

/**
 * Listing rows with `host_reliability` ({ ran, scheduled } or null) and `games_hosted` /
 * `games_last_90_days`, each a proven count or null when it could not be read. The figures
 * replace whatever the row carried. A failed read shows nothing and never fails the list.
 */
export async function withHostReliability(db, groups) {
  let known = new Map();
  try { known = await readHostHistory(db, groups.map((group) => group.id)); }
  catch (error) { console.warn('[home-games] host history unavailable:', error?.message || error); }
  return groups.map((group) => {
    const history = known.get(String(group.id));
    return { ...group, host_reliability: history?.reliability || null,
      games_hosted: history?.hosted ?? null, games_last_90_days: history?.recent ?? null };
  });
}
