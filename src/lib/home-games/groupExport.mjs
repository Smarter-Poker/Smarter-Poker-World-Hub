// "Export Everything First" beside Delete Group (2026-12-30): the host's games with
// attendance totals, and the roster file they can already download. Read with the
// host's own session, so the database decides what they may see. Totals only: no
// player is named in the games file, and no address or private note is in either.
import { exportRoster, rowsToCsv } from './hostTools.mjs';
import { fetchAllHomeGameDirectoryRows } from './geoDirectoryServer.mjs';

async function every(query) {
  const result = await fetchAllHomeGameDirectoryRows(query);
  if (result.error || !result.complete) throw result.error || new Error('Incomplete Export');
  return result.rows;
}

export async function exportGames(db, group) {
  const games = await every((start, end) => db.from('commander_home_games')
    .select('id, title, scheduled_date, start_time, end_time, timezone, game_type, stakes, format, status, buyin_min, buyin_max, max_players')
    .eq('group_id', group).order('scheduled_date', { ascending: true }).order('id', { ascending: true }).range(start, end));
  const totals = new Map(games.map((game) => [game.id, { going: 0, guests: 0, waitlist: 0, checked_in: 0 }]));
  for (let i = 0; i < games.length; i += 100) {
    // in-list: at most 100 game ids per request
    const batch = games.slice(i, i + 100).map((game) => game.id);
    const replies = await every((start, end) => db.from('commander_home_rsvps')
      .select('id, game_id, response, bringing_guests, checked_in_at').in('game_id', batch)
      .order('id', { ascending: true }).range(start, end));
    for (const reply of replies) {
      const total = totals.get(reply.game_id);
      if (!total) continue;
      if (reply.response === 'yes') { total.going += 1; total.guests += Math.max(0, Number(reply.bringing_guests) || 0); }
      if (reply.response === 'waitlist') total.waitlist += 1;
      if (reply.checked_in_at) total.checked_in += 1;
    }
  }
  return rowsToCsv(games.map(({ id, ...game }) => ({ ...game, ...totals.get(id) })));
}

/** Both files, or a throw: a host about to delete must never be handed half of it as everything. */
export async function exportGroup(db, group) {
  const [games, roster] = await Promise.all([exportGames(db, group), exportRoster(db, group)]);
  return [['games-and-attendance', games], ['roster', roster]].filter(([, csv]) => csv);
}
